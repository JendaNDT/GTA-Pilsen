[Historie etap](historie.md) · [Zadání E91](E91.md) · [Protokol](../E91.md)

# Stav rozpracované etapy

E91 na větvi `etapa/E91` vychází z revize `2d08fd0`. Všech šest míst používá společné prostorové dotazy a dlaždice. Zbývá dokončit ověření dlažby na náměstí, kontrolu jader, návod a závěrečná měření.

Krok 1 prošel místním ověřením. Prošlo všech 489 jednotkových zkoušek, ESLint, produkční sestavení a čtyři prohlížečové zkoušky semínka a minutového otisku ve WebGL 2 a WebGPU.

Krok 2 je hotový. Vzor šesti míst vznikl před převodem prvního místa. Úplná místní sada prošla se 490 jednotkovými testy, čtyři scénáře otisku prošly a sestavení i ESLint jsou v pořádku.

Krok 3 prošel s prázdným rejstříkem. Všech 491 jednotkových testů, sestavení, ESLint a čtyři zkoušky simulace uspěly.

Krok 4 převedl Lochotínský pavilonek na společné rozhraní. Prošlo 491 jednotkových a 52 prohlížečových testů, sestavení a ESLint. Všech šest vzorů míst souhlasí.

Krok 5a převedl morový sloup na společné rozhraní. Prošlo 491 jednotkových a 4 prohlížečových testů, sestavení a ESLint. Všech šest vzorů míst souhlasí.

Krok 5b převedl střechy na Borech na společné rozhraní. Prošlo 491 jednotkových a 4 prohlížečových testů, sestavení a ESLint. Všech šest vzorů míst souhlasí.

Krok 5c převedl kašny na náměstí na společné rozhraní. Prošlo 491 jednotkových a 4 prohlížečových testů, sestavení a ESLint. Všech šest vzorů míst souhlasí.

Krok 5d převedl kašny v sadech na společné rozhraní. Prošlo 491 jednotkových a 4 prohlížečových testů, sestavení a ESLint. Všech šest vzorů míst souhlasí.

Krok 5e převedl pivovarskou bránu na společné rozhraní. Prošlo 491 jednotkových a 4 prohlížečových testů, sestavení a ESLint. Všech šest vzorů míst souhlasí.

Krok 6. Zkouška odjezdu o 2,2 km porovnala celé seznamy připojených rozbitných objektů před odjezdem a po návratu. Test sloupu čte společný seznam částí dlaždice. Kritéria rozbití, opravy a vzdáleného modelu zůstávají stejná. Prošlo 492 jednotkových a 20 prohlížečových zkoušek, ESLint a sestavení.

Krok 7. Čtyři body na osách herní dlažby i střed spadají do téže hlavní plochy náměstí v mapě. Původní jízdní obdélník je zachován i na hranách. Prošlo 493 jednotkových a 4 prohlížečových zkoušek, ESLint a sestavení.

Krok 8. Test prochází skutečné metody světa a správce dlaždic. Test Borů používá distribuovaná data a běžný konstruktor světa. Návod pro registraci památky je v architektuře. Prošlo 495 jednotkových a 98 prohlížečových zkoušek, ESLint a sestavení.
