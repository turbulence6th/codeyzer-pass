/**
 * Parola gücü tahmincisinin (passwordGuesses.ts) küçük sözlükleri. Sözcükler Türkçe harfleri katlanmış yazılır (ş → s,
 * ı → i, ğ → g, ü → u, ö → o, ç → c): tahminci parolayı da aynı biçimde katlar. Her listede sıra sıklıktır (ilk sözcük en
 * çok kullanılan): sözcüğün sırası saldırganın onu kaçıncı denemede bulacağının tahminidir. Liste küçük tutulur (eklentiye
 * ve mobil pakete girer); amacı her sözcüğü bilmek değil, en çok denenenleri tanımaktır.
 */

/** Sızıntı listelerinde en sık görülen parolalar (İngilizce ve Türkçe), sıklık sırasıyla. */
const PASSWORDS = `
123456 password 123456789 12345678 12345 qwerty 1234567 111111 1234567890 123123 abc123 1234 password1 iloveyou 1q2w3e4r
000000 qwerty123 zaq12wsx dragon sunshine princess letmein 654321 monkey 1qaz2wsx 123321 qwertyuiop superman asdfghjkl
trustno1 football baseball welcome admin master hello shadow michael freedom whatever starwars login charlie batman access
ninja mustang hunter soccer harley hockey killer computer internet cheese summer flower secret lovely angel 666666 121212
987654321 7777777 112233 1q2w3e 123qwe qazwsx asdf1234 aa123456 a123456 123456a abcd1234 q1w2e3r4 1111 0000 159753
147258369 147258 696969 555555 789456 789456123 azerty changeme default root administrator guest test sifre parola
sifre123 parola123 sifrem parolam sifresiz galatasaray fenerbahce besiktas trabzonspor cimbom fener kartal turkiye ataturk
istanbul ankara izmir askim seviyorum seniseviyorum canim bebegim hayatim sevgilim bitanem birtanem allah bismillah
mustafakemal asdasd qweasd asd123 qwe123 zxcvbnm zxcvbn
`;

/** Sık kullanılan Türkçe sözcükler. */
const TURKISH = `
ask sevgi hayat dunya anne baba kardes abla abi dede nine cocuk bebek arkadas dost aile ev okul para kedi kopek kus balik
aslan kaplan kurt kartal sahin ayi tilki tavsan fare inek koyun keci tavuk horoz ari kelebek yilan elma armut kiraz cilek
muz portakal limon uzum karpuz kavun seftali erik nar incir domates biber patates sogan ekmek cay kahve sut bal seker tuz
yemek kirmizi mavi yesil sari siyah beyaz mor pembe turuncu gri kahverengi lacivert deniz gunes yildiz bulut yagmur kar
ruzgar dag orman agac cicek gul lale papatya menekse toprak ates hava gok gece gun sabah aksam ogle yaz kis bahar
sonbahar ilkbahar zaman saat dakika yil hafta pazartesi sali carsamba persembe cuma cumartesi pazar ocak subat mart nisan
mayis haziran temmuz agustos eylul ekim kasim aralik bir iki dort bes alti yedi sekiz dokuz yuz bin milyon kalem kitap
defter masa sandalye kapi pencere araba otobus ucak gemi tren yol sokak cadde sehir koy ulke vatan bayrak millet halk
kral kralice prens prenses sultan padisah pasa bey hanim efendi aga hoca ogretmen doktor polis asker futbol basket
voleybol takim gol sampiyon aslanlar kanarya kara guzel cirkin buyuk kucuk yeni eski iyi kotu sicak soguk tatli aci uzun
kisa genc yasli mutlu uzgun hizli yavas guclu zayif sessiz deli akilli sevimli tatlim melek kalbim gonul yurek ruh can
mutluluk umut huzur baris ozgurluk zafer basari sans kader ruya hayal sir gizli oyun muzik sarki film resim sanat
bilgisayar telefon oyuncak top bisiklet motor ay altin gumus elmas inci tas demir dunyam hayatim canim askim tanri
sevda sevgilim yarim gulum kuzum bebegim prensesim aslanim kartalim gece yarisi yildizim
`;

/** Sık kullanılan İngilizce sözcükler. */
const ENGLISH = `
love pass word sun star moon sky baby honey sweet heart lucky happy summer winter spring autumn orange apple banana cherry
lemon purple yellow green blue black white red silver golden gold diamond ocean river mountain tiger lion eagle wolf bear
dog cat horse fish bird snake phoenix king queen prince knight hello friend family mother father sister brother money
power magic music dance rock metal guitar game player gamer pirate soldier liberty peace forever always never nothing
something everything forget office house home school work coffee chocolate pizza cookie candy sugar pepper ginger butter
correct battery staple dream fire water earth wind light dark night day time life world heaven hell devil god jesus
christ angel demon ghost shadow storm thunder rain snow ice cold hot fast speed racing car truck bike boat ship plane
train city country street road garden tree forest flower rose lily daisy money cash bank card phone mobile apple google
facebook instagram twitter youtube netflix amazon microsoft windows linux android iphone samsung nokia sony pokemon mario
zelda naruto matrix
`;

/** Sık kullanılan adlar (Türkçe ve İngilizce). */
const NAMES = `
mehmet mustafa ahmet ali huseyin hasan ibrahim ismail osman yusuf murat omer ramazan halil suleyman abdullah mahmut recep
salih fatih kadir emre hakan burak serkan kemal erkan yasin enes emir eren cem baris onur volkan gokhan tolga ozan kaan
berk arda efe mert ege oguz turgut tarik fatma ayse emine hatice zeynep elif meryem hulya ozlem esra merve busra kubra
tugba ebru derya seda gamze aslihan ceren ece irem asli nur yasemin dilek songul selin defne zehra ela azra nehir michael
jordan thomas daniel andrew joshua matthew robert david james john charlie george jessica ashley amanda jennifer michelle
nicole sarah hannah anna maria jack harry oliver emma sophie
`;

/** Şehirler, ülkeler ve takımlar. */
const PLACES = `
istanbul ankara izmir bursa antalya adana konya gaziantep sanliurfa kocaeli mersin diyarbakir hatay manisa kayseri
samsun balikesir kahramanmaras van aydin denizli sakarya tekirdag mugla eskisehir mardin trabzon malatya erzurum ordu
afyon sivas tokat zonguldak kutahya elazig rize edirne canakkale bodrum kibris turkiye galatasaray fenerbahce besiktas
trabzonspor bursaspor goztepe karsiyaka london paris berlin newyork america england texas florida chicago california
germany france italy spain russia europe
`;

/** Türkçe sözcüğe eklenen sık ekler ("elmalar", "kedicik", "canimsin"): sözcükten ayrı, küçük bir sözlük gibi sayılır. */
const SUFFIXES = `
lar ler cik cuk cim cum sin sun lari leri imiz iniz miz niz
`;

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** Sözlükler: her biri kendi sıklık sırasıyla. */
export const DICTIONARIES: readonly (readonly string[])[] = [words(PASSWORDS), words(TURKISH), words(ENGLISH), words(NAMES), words(PLACES), words(SUFFIXES)];

/** Parola olmayan sözcükler (parola cümlesi denemesi için). */
export const COMMON_WORDS: readonly string[] = [...words(TURKISH), ...words(ENGLISH), ...words(NAMES), ...words(PLACES)];
