// Vzorkování zapneme až po přípravě trasy, jinak by žebříček ovládly mapové dlaždice při startu.
import { SourceMap } from 'node:module';

export function summarizeCollections(events) {
  // Události V8.GC* obsahují dílčí i souběžné fáze téhož úklidu.
  const mainThreads = new Set(
    events
      .filter((e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain')
      .map((e) => e.pid + '/' + e.tid),
  );
  const pauses = events.filter(
    (e) => e.ph === 'X' && mainThreads.has(e.pid + '/' + e.tid) && (e.name === 'MinorGC' || e.name === 'MajorGC'),
  );
  const durations = pauses.map((e) => e.dur / 1000).sort((a, b) => a - b);
  return {
    minor: pauses.filter((e) => e.name === 'MinorGC').length,
    major: pauses.filter((e) => e.name === 'MajorGC').length,
    totalMs: durations.reduce((sum, ms) => sum + ms, 0),
    maxMs: durations.at(-1) ?? 0,
    p95Ms: durations[Math.ceil(durations.length * 0.95) - 1] ?? 0,
  };
}

export async function allocationReport(head, pageUrl) {
  const maps = new Map(),
    totals = new Map();
  const origin = new URL(pageUrl).origin;
  async function original(frame) {
    const url = frame.url;
    if (!url || !/^https?:/.test(url) || new URL(url).origin !== origin) return null;
    if (!maps.has(url)) {
      let map = null;
      try {
        const mapUrl = new URL(url);
        mapUrl.pathname += '.map';
        const response = await fetch(mapUrl);
        if (response.ok) map = new SourceMap(await response.json());
      } catch {
        // Sestavení pro hráče nemusí obsahovat mapy zdrojů.
      }
      maps.set(url, map);
    }
    const entry = maps.get(url)?.findEntry(frame.lineNumber, frame.columnNumber);
    const fallback = frame.functionName || '(bezejmenná funkce)';
    if (!entry?.originalSource) return fallback + ' · ' + new URL(url).pathname + ':' + (frame.lineNumber + 1);
    const path = entry.originalSource.includes('/node_modules/')
      ? 'node_modules/' + entry.originalSource.split('/node_modules/').at(-1)
      : entry.originalSource.replace(/^.*\/src\//, 'src/');
    return (entry.name ?? fallback) + ' · ' + path + ':' + (entry.originalLine + 1);
  }
  async function visit(node, caller) {
    // V8 může vykázat alokaci přímo ve vestavěné operaci push nebo subarray.
    // Přiřadíme ji nejbližšímu skriptu na témže zásobníku.
    const name = (await original(node.callFrame)) ?? caller;
    if (node.selfSize > 0) {
      const label = name ?? node.callFrame.functionName ?? '(prohlížeč)';
      totals.set(label, (totals.get(label) ?? 0) + node.selfSize);
    }
    for (const child of node.children ?? []) await visit(child, name);
  }
  await visit(head, null);
  return [...totals].sort((a, b) => b[1] - a[1]).map(([functionName, bytes]) => ({ functionName, bytes }));
}

export async function recordFrameAllocations(page) {
  const session = await page.context().newCDPSession(page);
  const events = [];
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value)
      if (event.name === 'MajorGC' || event.name === 'MinorGC' || event.name === 'thread_name') events.push(event);
  });
  await page.exposeBinding('__beginFrameAllocationSample', async () => {
    await session.send('HeapProfiler.enable');
    await session.send('HeapProfiler.startSampling', {
      samplingInterval: 32768,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    await session.send('Tracing.start', { categories: 'v8,devtools.timeline', transferMode: 'ReportEvents' });
  });
  let profileHead;
  await page.exposeBinding('__endFrameAllocationSample', async () => {
    const done = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve));
    await session.send('Tracing.end');
    const { profile } = await session.send('HeapProfiler.stopSampling');
    await done;
    profileHead = profile.head;
    await session.detach();
  });
  return async () => ({
    gc: summarizeCollections(events),
    allocations: await allocationReport(profileHead, page.url()),
  });
}
