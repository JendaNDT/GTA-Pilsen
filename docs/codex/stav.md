# E127 · Provoz, mimoúrovňová křížení a úplné testy

Výchozí revize `7a9d78d` po E126. Místní vývoj probíhá v samostatné pracovní složce E127.

1. Pravidla pro MHD, chodce, semafory a převrácené vozy mají jednotkové zkoušky. Výchozí
   místní ranní špička zaznamenala stání 430 s na Miléniu a 130,5 s v okolí Smetanových
   sadů. Diagnostika odhalila převrácený pickup vedený jako jedoucí vůz a blokování směru
   auty s evidovaným průjezdem křižovatkou. Na MacBooku po opravě prošla přednost na Americké
   a dvakrát deset minut špičky s nejdelším stáním 58,5 s na Miléniu a 118,5 s u Smetanových sadů.
2. Průjezdy křížením, vzhled chodníků a nový otisk jsou místně ověřené.
3. Pojistka chyb prošla jednotkově i v prohlížeči. Prošly zkoušky světlometů, vysílaných
   hlášení, prostorového zvuku a hlasitosti skupin.
4. Prošly cílené zkoušky všech 152 stanovišť kol, kamery, ovladače, taxi a vykreslovače.
   Ultra prošla změnou hustoty displeje při stejné velikosti okna.
5. Rozšíření kontroly formátu a výpis rozpočtů jsou ověřené. Na MacBooku prošlo v úplném
   běhu 440 ze 445 scénářů a pět zbývajících v samostatném závěrečném ověření po opravách.
   Rychlé kontroly revize `6dd24a9` na GitHubu prošly. [Úplná sada na Linuxu](https://github.com/JendaNDT/Grand-Tour-Pilsen/actions/runs/47453950525) našla tři selhání. Navazující změna řeší pořadí při dávání přednosti, krátké potvrzení přesunu a umístění měřicího vzorku světlometů.
   Všechny tři opravené scénáře prošly na MacBooku i v [následujícím úplném běhu](https://github.com/JendaNDT/Grand-Tour-Pilsen/actions/runs/47507655699).
   Tento běh našel čtyři problémy s časováním pojistky, zkoušek ovladače a ukončením zkoušky na Klatovské. Výsledky provozu v archivu splnily původní limity. Všechny čtyři upravené zkoušky i druhá špička u hlavního nádraží prošly místně se softwarovým WebGPU. K uzavření etapy je potřeba zelený úplný běh na Linuxu.
   Výsledky, zdroje, snímky a měření jsou v [protokolu](../E127.md).

Průběžné kontroly na MacBooku: 732 testů JavaScriptu a produkční sestavení prošly.
Na Macu mají cílené běhy i variantu s nativním WebGPU, zatímco běh na GitHubu používá
softwarový adaptér pod Linuxem.
