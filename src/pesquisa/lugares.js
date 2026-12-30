// src/pesquisa/lugares.js (v0.112.0) — os lugares que mais se perguntam, com os nomes que se usam no Brasil: onde ficam e o fuso
// de cada um. O serviço de cidades da busca (src/pesquisa/clima.js) escreve em português de Portugal ("Nova Iorque",
// "Singapura", "Copenhaga") e, para "Nova York", só achava uma cidadezinha do Maranhão. Daqui a resposta sai certa e na hora:
// que horas são em Tóquio não precisa de internet nenhuma, e o tempo em Paris é um pedido só. O que não está aqui, ele procura.
// Roda igual no Node e no navegador.
'use strict';

const { semAcento } = require('./texto');

// nome | outros jeitos de escrever (sem acento) | estado | país | latitude | longitude | fuso
const CIDADES = `
Aracaju||Sergipe|BR|-10.91|-37.07|America/Maceio
Belém||Pará|BR|-1.46|-48.49|America/Belem
Belo Horizonte|bh,belzonte|Minas Gerais|BR|-19.92|-43.94|America/Sao_Paulo
Boa Vista||Roraima|BR|2.82|-60.67|America/Boa_Vista
Brasília|bsb|Distrito Federal|BR|-15.79|-47.88|America/Sao_Paulo
Campo Grande||Mato Grosso do Sul|BR|-20.47|-54.62|America/Campo_Grande
Cuiabá||Mato Grosso|BR|-15.6|-56.1|America/Cuiaba
Curitiba|cwb|Paraná|BR|-25.43|-49.27|America/Sao_Paulo
Florianópolis|floripa|Santa Catarina|BR|-27.6|-48.55|America/Sao_Paulo
Fortaleza||Ceará|BR|-3.73|-38.53|America/Fortaleza
Goiânia||Goiás|BR|-16.68|-49.25|America/Sao_Paulo
João Pessoa|jampa|Paraíba|BR|-7.12|-34.86|America/Fortaleza
Macapá||Amapá|BR|0.03|-51.07|America/Belem
Maceió||Alagoas|BR|-9.67|-35.74|America/Maceio
Manaus||Amazonas|BR|-3.12|-60.02|America/Manaus
Natal||Rio Grande do Norte|BR|-5.79|-35.21|America/Fortaleza
Palmas||Tocantins|BR|-10.18|-48.33|America/Araguaina
Porto Alegre|poa|Rio Grande do Sul|BR|-30.03|-51.23|America/Sao_Paulo
Porto Velho||Rondônia|BR|-8.76|-63.9|America/Porto_Velho
Recife||Pernambuco|BR|-8.05|-34.88|America/Recife
Rio Branco||Acre|BR|-9.97|-67.81|America/Rio_Branco
Rio de Janeiro|rio|Rio de Janeiro|BR|-22.91|-43.17|America/Sao_Paulo
Salvador||Bahia|BR|-12.97|-38.5|America/Bahia
São Luís||Maranhão|BR|-2.53|-44.3|America/Fortaleza
São Paulo|sampa|São Paulo|BR|-23.55|-46.63|America/Sao_Paulo
Teresina||Piauí|BR|-5.09|-42.8|America/Fortaleza
Vitória||Espírito Santo|BR|-20.32|-40.34|America/Sao_Paulo
Fernando de Noronha|noronha|Pernambuco|BR|-3.85|-32.42|America/Noronha
Foz do Iguaçu|foz|Paraná|BR|-25.55|-54.59|America/Sao_Paulo
Nova York|nova iorque,new york,new york city,nyc,ny|Nova York|US|40.71|-74.01|America/New_York
Washington|washington dc,washington d.c.||US|38.91|-77.04|America/New_York
Boston||Massachusetts|US|42.36|-71.06|America/New_York
Filadélfia|philadelphia|Pensilvânia|US|39.95|-75.17|America/New_York
Atlanta||Geórgia|US|33.75|-84.39|America/New_York
Miami|florida|Flórida|US|25.76|-80.19|America/New_York
Orlando|disney|Flórida|US|28.54|-81.38|America/New_York
Chicago||Illinois|US|41.88|-87.63|America/Chicago
Houston|texas|Texas|US|29.76|-95.37|America/Chicago
Dallas||Texas|US|32.78|-96.8|America/Chicago
Nova Orleans|new orleans|Luisiana|US|29.95|-90.07|America/Chicago
Denver||Colorado|US|39.74|-104.99|America/Denver
Phoenix||Arizona|US|33.45|-112.07|America/Phoenix
Las Vegas|vegas|Nevada|US|36.17|-115.14|America/Los_Angeles
Los Angeles|california,hollywood|Califórnia|US|34.05|-118.24|America/Los_Angeles
São Francisco|san francisco|Califórnia|US|37.77|-122.42|America/Los_Angeles
San Diego||Califórnia|US|32.72|-117.16|America/Los_Angeles
Seattle||Washington|US|47.61|-122.33|America/Los_Angeles
Anchorage|alasca,alaska|Alasca|US|61.22|-149.9|America/Anchorage
Honolulu|havai,hawaii|Havaí|US|21.31|-157.86|Pacific/Honolulu
Toronto||Ontário|CA|43.65|-79.38|America/Toronto
Ottawa|otava|Ontário|CA|45.42|-75.7|America/Toronto
Montreal||Quebec|CA|45.5|-73.57|America/Toronto
Quebec|cidade de quebec|Quebec|CA|46.81|-71.21|America/Toronto
Winnipeg||Manitoba|CA|49.9|-97.14|America/Winnipeg
Calgary||Alberta|CA|51.05|-114.07|America/Edmonton
Vancouver||Colúmbia Britânica|CA|49.28|-123.12|America/Vancouver
Cidade do México|mexico city,cdmx||MX|19.43|-99.13|America/Mexico_City
Cancún||Quintana Roo|MX|21.16|-86.85|America/Cancun
Tijuana||Baixa Califórnia|MX|32.51|-117.04|America/Tijuana
Havana|la habana||CU|23.13|-82.38|America/Havana
Punta Cana|||DO|18.58|-68.4|America/Santo_Domingo
Santo Domingo|sao domingos||DO|18.49|-69.93|America/Santo_Domingo
San Juan|||PR|18.47|-66.11|America/Puerto_Rico
Kingston|||JM|17.97|-76.79|America/Jamaica
Porto Príncipe|port-au-prince||HT|18.54|-72.34|America/Port-au-Prince
Cidade do Panamá|panama city||PA|8.98|-79.52|America/Panama
San José|||CR|9.93|-84.08|America/Costa_Rica
Cidade da Guatemala|guatemala city||GT|14.63|-90.51|America/Guatemala
San Salvador|||SV|13.69|-89.22|America/El_Salvador
Tegucigalpa|||HN|14.07|-87.19|America/Tegucigalpa
Manágua|||NI|12.11|-86.24|America/Managua
Bogotá|||CO|4.71|-74.07|America/Bogota
Medellín|||CO|6.25|-75.56|America/Bogota
Cartagena|cartagena das indias||CO|10.39|-75.51|America/Bogota
Caracas|||VE|10.49|-66.88|America/Caracas
Quito|||EC|-0.18|-78.47|America/Guayaquil
Lima|||PE|-12.05|-77.04|America/Lima
Cusco|cuzco,machu picchu||PE|-13.53|-71.97|America/Lima
La Paz|||BO|-16.49|-68.12|America/La_Paz
Santa Cruz de la Sierra|||BO|-17.78|-63.18|America/La_Paz
Santiago|santiago do chile||CL|-33.45|-70.67|America/Santiago
Buenos Aires|||AR|-34.6|-58.38|America/Argentina/Buenos_Aires
Bariloche|san carlos de bariloche|Río Negro|AR|-41.13|-71.31|America/Argentina/Salta
Mendoza||Mendoza|AR|-32.89|-68.84|America/Argentina/Mendoza
Ushuaia||Terra do Fogo|AR|-54.8|-68.3|America/Argentina/Ushuaia
Montevidéu|montevideo||UY|-34.9|-56.16|America/Montevideo
Punta del Este|||UY|-34.96|-54.95|America/Montevideo
Assunção|asuncion||PY|-25.26|-57.58|America/Asuncion
Ciudad del Este|cidade do leste||PY|-25.51|-54.61|America/Asuncion
Georgetown|||GY|6.8|-58.16|America/Guyana
Paramaribo|||SR|5.85|-55.2|America/Paramaribo
Caiena|cayenne||GF|4.92|-52.31|America/Cayenne
Oranjestad|||AW|12.52|-70.03|America/Aruba
Willemstad|||CW|12.11|-68.93|America/Curacao
Nassau|||BS|25.05|-77.36|America/Nassau
Londres|london|Inglaterra|GB|51.51|-0.13|Europe/London
Manchester||Inglaterra|GB|53.48|-2.24|Europe/London
Liverpool||Inglaterra|GB|53.41|-2.98|Europe/London
Edimburgo|edinburgh,escocia|Escócia|GB|55.95|-3.19|Europe/London
Dublin|dublim||IE|53.35|-6.26|Europe/Dublin
Lisboa|lisbon||PT|38.72|-9.14|Europe/Lisbon
Porto|cidade do porto||PT|41.15|-8.61|Europe/Lisbon
Funchal|ilha da madeira|Madeira|PT|32.65|-16.91|Atlantic/Madeira
Ponta Delgada|acores|Açores|PT|37.74|-25.67|Atlantic/Azores
Madri|madrid||ES|40.42|-3.7|Europe/Madrid
Barcelona||Catalunha|ES|41.39|2.17|Europe/Madrid
Sevilha|sevilla|Andaluzia|ES|37.39|-5.98|Europe/Madrid
Paris|||FR|48.86|2.35|Europe/Paris
Marselha|marseille||FR|43.3|5.37|Europe/Paris
Nice|||FR|43.7|7.27|Europe/Paris
Mônaco|||MC|43.73|7.42|Europe/Monaco
Bruxelas|brussels,bruxelles||BE|50.85|4.35|Europe/Brussels
Amsterdã|amsterdam,amesterda,amesterdao||NL|52.37|4.9|Europe/Amsterdam
Luxemburgo|luxembourg||LU|49.61|6.13|Europe/Luxembourg
Berlim|berlin||DE|52.52|13.4|Europe/Berlin
Munique|munich|Baviera|DE|48.14|11.58|Europe/Berlin
Frankfurt||Hessen|DE|50.11|8.68|Europe/Berlin
Hamburgo|hamburg||DE|53.55|9.99|Europe/Berlin
Zurique|zurich||CH|47.37|8.54|Europe/Zurich
Genebra|geneva||CH|46.2|6.15|Europe/Zurich
Berna|bern||CH|46.95|7.45|Europe/Zurich
Viena|vienna||AT|48.21|16.37|Europe/Vienna
Roma|rome||IT|41.9|12.5|Europe/Rome
Milão|milan,milano||IT|45.46|9.19|Europe/Rome
Veneza|venice||IT|45.44|12.32|Europe/Rome
Florença|florence,firenze|Toscana|IT|43.77|11.26|Europe/Rome
Nápoles|naples||IT|40.85|14.27|Europe/Rome
Vaticano|cidade do vaticano||VA|41.9|12.45|Europe/Vatican
Atenas|athens||GR|37.98|23.73|Europe/Athens
Istambul|istanbul||TR|41.01|28.98|Europe/Istanbul
Ancara|ankara||TR|39.93|32.86|Europe/Istanbul
Praga|prague||CZ|50.08|14.44|Europe/Prague
Budapeste|budapest||HU|47.5|19.04|Europe/Budapest
Varsóvia|warsaw||PL|52.23|21.01|Europe/Warsaw
Cracóvia|krakow||PL|50.06|19.94|Europe/Warsaw
Bucareste|bucharest||RO|44.43|26.1|Europe/Bucharest
Sófia|||BG|42.7|23.32|Europe/Sofia
Belgrado|belgrade||RS|44.79|20.45|Europe/Belgrade
Zagreb|||HR|45.81|15.98|Europe/Zagreb
Liubliana|ljubljana||SI|46.06|14.51|Europe/Ljubljana
Bratislava|||SK|48.15|17.11|Europe/Bratislava
Estocolmo|stockholm||SE|59.33|18.07|Europe/Stockholm
Oslo|||NO|59.91|10.75|Europe/Oslo
Copenhague|copenhagen,copenhaga||DK|55.68|12.57|Europe/Copenhagen
Helsinque|helsinki,helsinquia||FI|60.17|24.94|Europe/Helsinki
Reykjavik|reiquiavique||IS|64.15|-21.94|Atlantic/Reykjavik
Moscou|moscow,moscovo||RU|55.76|37.62|Europe/Moscow
São Petersburgo|saint petersburg,st petersburg||RU|59.93|30.34|Europe/Moscow
Ecaterimburgo|yekaterinburg,ekaterinburg||RU|56.84|60.61|Asia/Yekaterinburg
Novosibirsk|||RU|55.03|82.92|Asia/Novosibirsk
Vladivostok|||RU|43.12|131.89|Asia/Vladivostok
Kiev|kyiv||UA|50.45|30.52|Europe/Kiev
Minsk|||BY|53.9|27.57|Europe/Minsk
Vilnius|||LT|54.69|25.28|Europe/Vilnius
Riga|||LV|56.95|24.11|Europe/Riga
Tallinn|talin||EE|59.44|24.75|Europe/Tallinn
Chisinau|||MD|47.01|28.86|Europe/Chisinau
Tirana|||AL|41.33|19.82|Europe/Tirane
Sarajevo|||BA|43.86|18.41|Europe/Sarajevo
Podgorica|||ME|42.44|19.26|Europe/Podgorica
Skopje|||MK|42|21.43|Europe/Skopje
Valeta|valletta||MT|35.9|14.51|Europe/Malta
Nicósia|||CY|35.17|33.36|Asia/Nicosia
Cairo|||EG|30.04|31.24|Africa/Cairo
Cidade do Cabo|cape town||ZA|-33.92|18.42|Africa/Johannesburg
Joanesburgo|johannesburg,johanesburgo||ZA|-26.2|28.05|Africa/Johannesburg
Luanda|||AO|-8.84|13.23|Africa/Luanda
Maputo|||MZ|-25.97|32.57|Africa/Maputo
Cidade da Praia|||CV|14.93|-23.51|Atlantic/Cape_Verde
Bissau|||GW|11.86|-15.6|Africa/Bissau
São Tomé|||ST|0.34|6.73|Africa/Sao_Tome
Lagos|||NG|6.52|3.38|Africa/Lagos
Acra|accra||GH|5.6|-0.19|Africa/Accra
Dacar|dakar||SN|14.72|-17.47|Africa/Dakar
Nairóbi|||KE|-1.29|36.82|Africa/Nairobi
Adis Abeba|addis ababa||ET|9.03|38.74|Africa/Addis_Ababa
Casablanca|||MA|33.57|-7.59|Africa/Casablanca
Marrakech|marraquexe,marrakesh||MA|31.63|-8|Africa/Casablanca
Argel|||DZ|36.75|3.06|Africa/Algiers
Túnis|||TN|36.81|10.18|Africa/Tunis
Trípoli|||LY|32.89|13.19|Africa/Tripoli
Kinshasa|||CD|-4.32|15.31|Africa/Kinshasa
Windhoek|||NA|-22.56|17.08|Africa/Windhoek
Harare|||ZW|-17.83|31.05|Africa/Harare
Dar es Salaam|||TZ|-6.79|39.21|Africa/Dar_es_Salaam
Kampala|||UG|0.35|32.58|Africa/Kampala
Dubai|||AE|25.2|55.27|Asia/Dubai
Abu Dhabi|abu dabi||AE|24.45|54.38|Asia/Dubai
Doha|||QA|25.29|51.53|Asia/Qatar
Manama|||BH|26.23|50.59|Asia/Bahrain
Mascate|muscat||OM|23.59|58.41|Asia/Muscat
Riad|riade,riyadh||SA|24.71|46.68|Asia/Riyadh
Meca|mecca||SA|21.39|39.86|Asia/Riyadh
Cidade do Kuwait|kuwait city||KW|29.38|47.98|Asia/Kuwait
Jerusalém|||IL|31.77|35.21|Asia/Jerusalem
Tel Aviv|tel-aviv||IL|32.09|34.78|Asia/Jerusalem
Beirute|beirut||LB|33.89|35.5|Asia/Beirut
Amã|amman||JO|31.95|35.93|Asia/Amman
Damasco|damascus||SY|33.51|36.28|Asia/Damascus
Bagdá|baghdad||IQ|33.32|44.37|Asia/Baghdad
Teerã|tehran,teerao||IR|35.69|51.39|Asia/Tehran
Cabul|kabul||AF|34.56|69.21|Asia/Kabul
Baku|||AZ|40.41|49.87|Asia/Baku
Erevan|yerevan||AM|40.18|44.51|Asia/Yerevan
Tbilisi|||GE|41.72|44.79|Asia/Tbilisi
Tashkent|||UZ|41.3|69.24|Asia/Tashkent
Islamabad|||PK|33.68|73.05|Asia/Karachi
Nova Délhi|nova deli,new delhi,delhi,deli||IN|28.61|77.21|Asia/Kolkata
Mumbai|bombaim||IN|19.08|72.88|Asia/Kolkata
Bangalore|bengaluru||IN|12.97|77.59|Asia/Kolkata
Katmandu|kathmandu||NP|27.72|85.32|Asia/Kathmandu
Daca|dhaka||BD|23.81|90.41|Asia/Dhaka
Malé|||MV|4.18|73.51|Indian/Maldives
Bangkok|bangcoc,banguecoque||TH|13.76|100.5|Asia/Bangkok
Phuket|||TH|7.88|98.39|Asia/Bangkok
Phnom Penh|||KH|11.56|104.92|Asia/Phnom_Penh
Hanói|||VN|21.03|105.85|Asia/Ho_Chi_Minh
Cidade de Ho Chi Minh|ho chi minh,saigon||VN|10.82|106.63|Asia/Ho_Chi_Minh
Singapura|cingapura,singapore||SG|1.35|103.82|Asia/Singapore
Kuala Lumpur|||MY|3.14|101.69|Asia/Kuala_Lumpur
Jacarta|jakarta||ID|-6.21|106.85|Asia/Jakarta
Bali|denpasar||ID|-8.65|115.22|Asia/Makassar
Jayapura|||ID|-2.53|140.72|Asia/Jayapura
Díli|||TL|-8.56|125.57|Asia/Dili
Manila|||PH|14.6|120.98|Asia/Manila
Hong Kong|||HK|22.32|114.17|Asia/Hong_Kong
Macau|||MO|22.2|113.55|Asia/Macau
Taipé|taipei||TW|25.03|121.57|Asia/Taipei
Pequim|beijing||CN|39.9|116.41|Asia/Shanghai
Xangai|shanghai||CN|31.23|121.47|Asia/Shanghai
Shenzhen|||CN|22.54|114.06|Asia/Shanghai
Seul|seoul||KR|37.57|126.98|Asia/Seoul
Pyongyang|||KP|39.04|125.76|Asia/Pyongyang
Tóquio|tokyo||JP|35.68|139.69|Asia/Tokyo
Osaka|||JP|34.69|135.5|Asia/Tokyo
Quioto|kyoto||JP|35.01|135.77|Asia/Tokyo
Hamamatsu|||JP|34.71|137.73|Asia/Tokyo
Nagoya|nagoia||JP|35.18|136.91|Asia/Tokyo
Ulan Bator|||MN|47.89|106.91|Asia/Ulaanbaatar
Astana|||KZ|51.17|71.43|Asia/Almaty
Sydney|sidnei||AU|-33.87|151.21|Australia/Sydney
Melbourne|||AU|-37.81|144.96|Australia/Melbourne
Brisbane|||AU|-27.47|153.03|Australia/Brisbane
Adelaide|||AU|-34.93|138.6|Australia/Adelaide
Perth|||AU|-31.95|115.86|Australia/Perth
Camberra|canberra||AU|-35.28|149.13|Australia/Sydney
Auckland|||NZ|-36.85|174.76|Pacific/Auckland
Wellington|||NZ|-41.29|174.78|Pacific/Auckland
Suva|||FJ|-18.14|178.44|Pacific/Fiji
`;

// sigla | nome | outros jeitos de escrever (sem acento) | a cidade que responde por ele (várias: ele tem mais de um fuso)
const PAISES = `
BR|Brasil|brazil|Brasília,Manaus,Rio Branco,Fernando de Noronha
US|Estados Unidos|eua,usa,us,estados unidos da america,united states|Nova York,Chicago,Denver,Los Angeles
CA|Canadá||Toronto,Winnipeg,Calgary,Vancouver
MX|México||Cidade do México,Cancún,Tijuana
RU|Rússia||Moscou,Ecaterimburgo,Novosibirsk,Vladivostok
AU|Austrália||Sydney,Brisbane,Adelaide,Perth
ID|Indonésia||Jacarta,Bali,Jayapura
PT|Portugal||Lisboa,Ponta Delgada
AR|Argentina||Buenos Aires
BO|Bolívia||La Paz
CL|Chile||Santiago
CO|Colômbia||Bogotá
CR|Costa Rica||San José
CU|Cuba||Havana
DO|República Dominicana||Santo Domingo
EC|Equador||Quito
SV|El Salvador||San Salvador
GF|Guiana Francesa||Caiena
AW|Aruba||Oranjestad
CW|Curaçao||Willemstad
BS|Bahamas||Nassau
GT|Guatemala||Cidade da Guatemala
GY|Guiana||Georgetown
HT|Haiti||Porto Príncipe
HN|Honduras||Tegucigalpa
JM|Jamaica||Kingston
NI|Nicarágua||Manágua
PA|Panamá||Cidade do Panamá
PY|Paraguai||Assunção
PE|Peru||Lima
PR|Porto Rico|puerto rico|San Juan
SR|Suriname||Paramaribo
UY|Uruguai||Montevidéu
VE|Venezuela||Caracas
DE|Alemanha||Berlim
AT|Áustria||Viena
BE|Bélgica||Bruxelas
BY|Belarus|bielorrussia|Minsk
BG|Bulgária||Sófia
CZ|Tchéquia|republica tcheca,chequia,republica checa|Praga
HR|Croácia||Zagreb
DK|Dinamarca||Copenhague
SK|Eslováquia||Bratislava
SI|Eslovênia||Liubliana
ES|Espanha||Madri
EE|Estônia||Tallinn
FI|Finlândia||Helsinque
FR|França||Paris
GR|Grécia||Atenas
HU|Hungria||Budapeste
IE|Irlanda||Dublin
IS|Islândia||Reykjavik
IT|Itália||Roma
LV|Letônia||Riga
LT|Lituânia||Vilnius
LU|Luxemburgo||Luxemburgo
MC|Mônaco||Mônaco
NO|Noruega||Oslo
NL|Países Baixos|holanda|Amsterdã
PL|Polônia||Varsóvia
GB|Reino Unido|inglaterra,gra-bretanha,gra bretanha,uk,england|Londres
RO|Romênia||Bucareste
RS|Sérvia||Belgrado
SE|Suécia||Estocolmo
CH|Suíça||Zurique
TR|Turquia||Istambul
UA|Ucrânia||Kiev
VA|Vaticano||Vaticano
MD|Moldávia|moldova|Chisinau
AL|Albânia||Tirana
BA|Bósnia e Herzegovina|bosnia|Sarajevo
ME|Montenegro||Podgorica
MK|Macedônia do Norte|macedonia|Skopje
MT|Malta||Valeta
CY|Chipre||Nicósia
ZA|África do Sul||Joanesburgo
AO|Angola||Luanda
DZ|Argélia||Argel
CV|Cabo Verde||Cidade da Praia
EG|Egito||Cairo
ET|Etiópia||Adis Abeba
GH|Gana||Acra
GW|Guiné-Bissau|guine bissau|Bissau
MA|Marrocos||Casablanca
MZ|Moçambique||Maputo
NG|Nigéria||Lagos
KE|Quênia||Nairóbi
ST|São Tomé e Príncipe||São Tomé
SN|Senegal||Dacar
TN|Tunísia||Túnis
LY|Líbia||Trípoli
CD|República Democrática do Congo|congo|Kinshasa
NA|Namíbia||Windhoek
ZW|Zimbábue|zimbabwe|Harare
TZ|Tanzânia||Dar es Salaam
UG|Uganda||Kampala
AF|Afeganistão||Cabul
SA|Arábia Saudita||Riad
BH|Bahrein|barein|Manama
OM|Omã||Mascate
AZ|Azerbaijão||Baku
AM|Armênia||Erevan
GE|Geórgia||Tbilisi
UZ|Uzbequistão||Tashkent
KH|Camboja||Phnom Penh
BD|Bangladesh||Daca
KZ|Cazaquistão||Astana
CN|China||Pequim
KP|Coreia do Norte||Pyongyang
KR|Coreia do Sul|coreia|Seul
AE|Emirados Árabes Unidos|emirados arabes,emirados|Dubai
PH|Filipinas||Manila
HK|Hong Kong||Hong Kong
IN|Índia||Nova Délhi
IR|Irã||Teerã
IQ|Iraque||Bagdá
IL|Israel||Jerusalém
JP|Japão|japan|Tóquio
JO|Jordânia||Amã
KW|Kuwait||Cidade do Kuwait
LB|Líbano||Beirute
MO|Macau||Macau
MY|Malásia||Kuala Lumpur
MV|Maldivas||Malé
MN|Mongólia||Ulan Bator
NP|Nepal||Katmandu
PK|Paquistão||Islamabad
QA|Catar|qatar|Doha
SG|Singapura|cingapura|Singapura
SY|Síria||Damasco
TH|Tailândia||Bangkok
TW|Taiwan||Taipé
TL|Timor-Leste|timor leste|Díli
VN|Vietnã|vietname|Hanói
FJ|Fiji||Suva
NZ|Nova Zelândia||Auckland
`;

const ESTADOS = Object.freeze({
  __proto__: null, ac: 'acre', al: 'alagoas', ap: 'amapa', am: 'amazonas', ba: 'bahia', ce: 'ceara', df: 'distrito federal', es: 'espirito santo', go: 'goias', ma: 'maranhao',
  mt: 'mato grosso', ms: 'mato grosso do sul', mg: 'minas gerais', pa: 'para', pb: 'paraiba', pr: 'parana', pe: 'pernambuco', pi: 'piaui', rj: 'rio de janeiro', rn: 'rio grande do norte',
  rs: 'rio grande do sul', ro: 'rondonia', rr: 'roraima', sc: 'santa catarina', sp: 'sao paulo', se: 'sergipe', to: 'tocantins',
});

const linhas = (t) => t.trim().split('\n').map((l) => l.split('|'));
const chave = (t) => semAcento(t).replace(/[’'.]/g, '').replace(/\s+/g, ' ').trim();
const apelidos = (t) => t.split(',').filter(Boolean);

let mapas = null;
function montar() {
  if (mapas) return mapas;
  const paises = new Map(); // o nome ou o apelido de um país -> ele
  const porSigla = new Map();
  const cidades = new Map(); // o nome ou o apelido de uma cidade (ou o de um estado do Brasil) -> ela
  const lista = [];
  for (const [sigla, nome, outros, representantes] of linhas(PAISES)) {
    const p = { sigla, nome, representantes: representantes.split(',') };
    porSigla.set(sigla, p);
    for (const x of [nome, ...apelidos(outros)]) paises.set(chave(x), p);
  }
  for (const [nome, outros, estado, sigla, lat, lon, fuso] of linhas(CIDADES)) {
    const c = Object.freeze({ nome, estado, pais: porSigla.get(sigla).nome, sigla, lat: Number(lat), lon: Number(lon), fuso, gente: 0 });
    lista.push(c);
    for (const x of [nome, ...apelidos(outros)]) cidades.set(chave(x), c);
  }
  const capitais = lista.slice(0, 27);
  // "vai chover no Paraná?", "que horas são em SP?": a capital responde pelo estado
  for (const c of capitais) {
    const estado = chave(c.estado);
    for (const x of [estado, Object.keys(ESTADOS).find((s) => ESTADOS[s] === estado)]) if (!cidades.has(x)) cidades.set(x, c);
  }
  mapas = { paises, porSigla, cidades, lista, capitais };
  return mapas;
}

/** A sigla de um país pelo nome ("estados unidos" -> "US"); '' quando não é um país da lista. */
const siglaDoPais = (nome) => (montar().paises.get(chave(nome)) || { sigla: '' }).sigla;

/**
 * Os lugares da lista que a pessoa quis dizer: um só, ou as cidades que respondem por um país de mais de um fuso (`doPais`).
 * null: o nome não está aqui, ou está em outro estado ou país do que ela disse ("Paris, Texas").
 */
function conhecidos({ nome, regiao = '' }) {
  const m = montar();
  const n = chave(nome);
  if (!n) return null;
  const cidade = m.cidades.get(n);
  if (cidade) {
    const r = chave(regiao);
    const daRegiao = !r || r === chave(cidade.estado) || r === cidade.sigla.toLowerCase() || siglaDoPais(r) === cidade.sigla;
    return daRegiao ? { lugares: [cidade] } : null;
  }
  const pais = regiao ? null : m.paises.get(n);
  return pais ? { lugares: pais.representantes.map((x) => m.cidades.get(chave(x))), doPais: pais.nome } : null;
}

module.exports = { ESTADOS, conhecidos, siglaDoPais, _todos: () => montar() };
