# E127 · Provoz, mimoúrovňová křížení a úplné testy

Výchozí revize `7a9d78d` po E126. Místní vývoj probíhá v samostatné pracovní složce E127.

1. Pravidla pro MHD, chodce, semafory a převrácené vozy mají jednotkové zkoušky. Výchozí
   místní ranní špička zaznamenala stání 430 s na Miléniu a 130,5 s v okolí Smetanových
   sadů. Diagnostika odhalila převrácený pickup vedený jako jedoucí vůz a blokování směru
   auty s evidovaným průjezdem křižovatkou. Běží opakované prohlížečové ověření.
2. Průjezdy křížením, vzhled chodníků a nový otisk jsou místně ověřené.
3. Pojistka chyb prošla jednotkově a v prohlížeči. Probíhá opakované ověřování zvuku.
4. Probíhá kontrola kol, kamery, ovladače, taxi a vykreslovače.
5. Úplná zkouška, závěrečné měření a protokol zbývají.

Průběžné kontroly na MacBooku: 731 testů JavaScriptu a produkční sestavení prošly.
Na Macu mají cílené běhy i variantu s nativním WebGPU, zatímco běh na GitHubu používá
softwarový adaptér pod Linuxem.
