package gen

import "strings"

// ls is a list written in one line: "a|b|c".
func ls(s string) []string {
	var out []string
	for _, p := range strings.Split(s, "|") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// patterns holds the ways of saying each kind of request: "task/en" → …
var patterns = map[string][]string{}

func pat(intent, lang, lines string) {
	for _, l := range strings.Split(lines, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			patterns[intent+"/"+lang] = append(patterns[intent+"/"+lang], l)
		}
	}
}

// The words. Every name is a common one: none is anybody's.
var (
	peopleEN = ls("Ana|Rui|João|Maria|Pedro|Sofia|Tom|Emma|Mum|Dad|the plumber|the bank|the doctor|my sister|my brother|Grandma|the landlord|the school|the vet|Inês|Miguel|Sara|Luke|Olivia|the dentist|the garage|my boss|the neighbour|Carla|Nuno|Jack|Helen")
	peoplePT = ls("a Ana|o Rui|o João|a Maria|o Pedro|a Sofia|a mãe|o pai|o canalizador|o banco|a médica|a minha irmã|o meu irmão|a avó|o senhorio|a escola|o veterinário|a Inês|o Miguel|a Sara|o dentista|a oficina|o meu chefe|a vizinha|a Carla|o Nuno|o Tiago|a Beatriz|o avô|a professora")

	itemsEN = ls("milk|eggs|bread|coffee|olive oil|batteries|stamps|toothpaste|rice|tomatoes|cat food|light bulbs|washing powder|butter|cheese|apples|onions|paper towels|tea|sugar|flour|shampoo|pasta|potatoes|bananas|yoghurt|a birthday card|tissues|salt|garlic|oranges|soap")
	itemsPT = ls("leite|ovos|pão|café|azeite|pilhas|selos|pasta de dentes|arroz|tomates|comida para o gato|lâmpadas|detergente|manteiga|queijo|maçãs|cebolas|papel de cozinha|chá|açúcar|farinha|champô|massa|batatas|bananas|iogurtes|um postal de aniversário|lenços|sal|alho|laranjas|sabonete")

	tasksEN = ls("call <p>|email <p>|text <p>|buy <i>|pay the electricity bill|pay the rent|water the plants|take out the rubbish|pick up the parcel|renew my passport|book the flights|clean the kitchen|return the library books|charge the Kindle|feed the cat|send the invoice to <p>|ask <p> about the keys|write to <p>|cancel the gym|fix the bike|do the laundry|back up my photos|take the car to the garage|order <i>|get <i>|pick up <i> on the way home|finish the report|read chapter three|study for the exam|wish <p> a happy birthday|book a table for two|check the tyres|defrost the freezer|hang the washing|take my pills|call <p> back|bring <i> to <p>|return <p>'s book|mow the lawn|sign the papers|go to the post office|update my CV|plan the trip to <c>|buy a present for <p>|buy <i> and <i>|phone <p>|tidy my desk|print the tickets")
	tasksPT = ls("ligar <ap>|mandar um email <ap>|comprar <i>|pagar a conta da luz|pagar a renda|regar as plantas|levar o lixo|ir buscar a encomenda|renovar o passaporte|marcar os voos|limpar a cozinha|devolver os livros à biblioteca|carregar o Kindle|dar de comer ao gato|enviar a fatura <ap>|perguntar <ap> pelas chaves|escrever <ap>|cancelar o ginásio|arranjar a bicicleta|tratar da roupa|fazer cópia das fotos|levar o carro à oficina|encomendar <i>|trazer <i>|acabar o relatório|ler o capítulo três|estudar para o exame|dar os parabéns <ap>|reservar mesa para dois|ver a pressão dos pneus|descongelar o congelador|estender a roupa|tomar os comprimidos|devolver a chamada <ap>|levar <i> <ap>|cortar a relva|assinar os papéis|ir aos correios|atualizar o currículo|planear a viagem a <c>|comprar uma prenda para <p>|telefonar <ap>|marcar consulta no dentista|comprar <i> e <i>|arrumar a secretária|imprimir os bilhetes")

	eventsEN = ls("dentist|lunch with <p>|dinner with <p>|meeting with <p>|<p>'s birthday|football match|parents' evening|doctor's appointment|haircut|flight to <c>|coffee with <p>|team meeting|yoga class|piano lesson|book club|the concert|a job interview|the vet|car inspection|school play|trip to <c>|wedding|gym|swimming lesson|video call with <p>|dinner at <p>'s|eye test|the cinema with <p>|train to <c>|physiotherapy|parent meeting|language class|the market|blood test|drinks with <p>|the exam")
	eventsPT = ls("dentista|almoço com <p>|jantar com <p>|reunião com <p>|aniversário <dp>|jogo de futebol|reunião de pais|consulta médica|cabeleireiro|voo para <c>|café com <p>|reunião de equipa|aula de ioga|aula de piano|clube de leitura|o concerto|entrevista de emprego|veterinário|inspeção do carro|teatro da escola|viagem a <c>|casamento|ginásio|aula de natação|videochamada com <p>|jantar em casa <dp>|exame aos olhos|cinema com <p>|comboio para <c>|fisioterapia|aula de inglês|a feira|análises ao sangue|copos com <p>|o exame")

	notesEN = ls("the plumber comes at noon|the wifi password is on the fridge|<p> likes orchids|the car needs an oil change|the book club picked <b>|idea for the garden: a lemon tree|the spare key is under the blue pot|<p> owes me ten euros|the recipe needs two eggs and a lemon|parking spot B12|the meeting moved to room four|<p>'s new number ends in 42|the train leaves from platform 3|gift idea for <p>: a scarf|the boiler was serviced in March|we ran out of <i>|the tap in the bathroom is leaking|chapter five was the best so far|the dog had its vaccine today|the landlord said yes|bin day is now Thursday|the library closes at six on Saturdays|my locker code is in the wallet|tyre pressure should be 2.3|the paint colour is called sea mist|<p> is allergic to nuts|the film starts at nine|the flight number is in the email|the warranty ends next year|I liked the quote on page 40|<p> will bring <i> tomorrow|the shop opens at 8 on Monday")
	notesPT = ls("o canalizador vem ao meio-dia|a senha do wifi está no frigorífico|<p> gosta de orquídeas|o carro precisa de mudar o óleo|o clube de leitura escolheu <b>|ideia para o jardim: um limoeiro|a chave suplente está debaixo do vaso azul|<p> deve-me dez euros|a receita leva dois ovos e um limão|lugar de estacionamento B12|a reunião passou para a sala quatro|o novo número <dp> acaba em 42|o comboio parte da linha 3|ideia de prenda para <p>: um cachecol|a caldeira foi revista em março|acabou-se <i>|a torneira da casa de banho está a pingar|o capítulo cinco foi o melhor até agora|o cão levou a vacina hoje|o senhorio disse que sim|o lixo passa a ser à quinta|a biblioteca fecha às seis ao sábado|o código do cacifo está na carteira|a pressão dos pneus deve ser 2,3|a cor da tinta chama-se bruma do mar|<p> é alérgica a frutos secos|o filme começa às nove|o número do voo está no email|a garantia acaba para o ano|gostei da citação da página 40|<p> traz <i> amanhã|a loja abre às 8 na segunda")

	foodsEN = ls("the eggs|the pasta|the rice|the tea|the cake|the pizza|the laundry|the bread|my nap|the potatoes|the oven|the chicken|the soup|the coffee|a break|the fish")
	foodsPT = ls("os ovos|a massa|o arroz|o chá|o bolo|a pizza|a roupa|o pão|a sesta|as batatas|o forno|o frango|a sopa|o café|uma pausa|o peixe")

	wordsEN = ls("serendipity|ephemeral|ubiquitous|melancholy|petrichor|resilient|ambiguous|eloquent|nostalgia|pragmatic|whimsical|obsolete|candid|meticulous|ominous|lucid|frugal|tedious|vivid|benevolent|quixotic|laconic|sonder|gregarious|ineffable|stoic|pensive|austere|zeal|wanderlust|aloof|brisk")
	wordsPT = ls("saudade|efémero|ubíquo|melancolia|resiliente|ambíguo|eloquente|nostalgia|pragmático|obsoleto|meticuloso|lúcido|frugal|tédio|vívido|benevolente|quixotesco|lacónico|gregário|inefável|estoico|pensativo|austero|zelo|desenrascar|alfarrabista|madrugada|cafuné|fado|perene|sisudo|lampeiro")

	topicsEN = ls("Lisbon|the Tagus|Fernando Pessoa|photosynthesis|the Roman Empire|black holes|the Moon|Marie Curie|the French Revolution|E-Ink|the Azores|Vasco da Gama|volcanoes|the printing press|Jupiter|the Great Wall of China|octopuses|the Renaissance|Ada Lovelace|the Amazon river|jazz|the Eiffel Tower|penguins|the Silk Road|Leonardo da Vinci|Mount Everest|the Internet|ancient Egypt|the Beatles|Porto|lighthouses|the Atlantic Ocean|a neutron star|an eclipse|a sonnet|a glacier|a comet|an aqueduct|a monsoon|the Douro valley")
	topicsPT = ls("Lisboa|o Tejo|Fernando Pessoa|a fotossíntese|o Império Romano|os buracos negros|a Lua|Marie Curie|a Revolução Francesa|a tinta eletrónica|os Açores|Vasco da Gama|os vulcões|a imprensa|Júpiter|a Grande Muralha da China|os polvos|o Renascimento|Luís de Camões|o rio Amazonas|o fado|a Torre Eiffel|os pinguins|a Rota da Seda|Leonardo da Vinci|o Evereste|a Internet|o antigo Egito|Amália Rodrigues|o Porto|o 25 de Abril|a Madeira|os faróis|o oceano Atlântico|uma estrela de neutrões|um eclipse|um soneto|um glaciar|um cometa|um aqueduto|uma monção|o vale do Douro")

	appsEN = ls("the calculator|the calendar|my notes|notes|settings|the store|the dictionary|Wikipedia|the library|my books|the clock|the to-do list|my journal|habits|flashcards|the wallet|the news|sketch|files|the browser|the cookbook|highlights|the web|calculator|calendar|dictionary|the settings|the journal|the weather app|the notes app")
	appsPT = ls("a calculadora|o calendário|as minhas notas|as notas|as definições|a loja|o dicionário|a Wikipédia|a biblioteca|os meus livros|o relógio|a lista de tarefas|o meu diário|os hábitos|os cartões|a carteira|as notícias|o desenho|os ficheiros|o navegador|as receitas|os destaques|a web|calculadora|calendário|definições|dicionário|o diário|a aplicação do tempo|a aplicação das notas")

	queriesEN = ls("the leaking tap|the plumber|the wifi password|<p>'s birthday|the recipe for bread|the lemon tree|the trip to <c>|the oil change|parking|the gift for <p>|chapter five|the quote about courage|the meeting notes|the boiler|orchids|my locker code|the warranty|tyre pressure|the flight number|the paint colour|whales|the sea|loneliness|the book club|taxes|the vaccine|the dentist|ideas for the garden|the spare key|what <p> said|the rent|<i>")
	queriesPT = ls("a torneira a pingar|o canalizador|a senha do wifi|o aniversário <dp>|a receita do pão|o limoeiro|a viagem a <c>|a mudança de óleo|o estacionamento|a prenda para <p>|o capítulo cinco|a citação sobre a coragem|as notas da reunião|a caldeira|as orquídeas|o código do cacifo|a garantia|a pressão dos pneus|o número do voo|a cor da tinta|as baleias|o mar|a solidão|o clube de leitura|os impostos|a vacina|o dentista|as ideias para o jardim|a chave suplente|o que <p> disse|a renda|<i>")

	phrasesEN = ls("thank you|good morning|where is the station|I would like a coffee|how much is it|see you tomorrow|the bill, please|I don't understand|happy birthday|good night|excuse me|what time is it|I love you|the book is on the table|cheers|sorry|bread|water|friend|I am lost|do you speak English|one ticket to <c>|delicious|open the window|it is raining|butterfly|library")
	phrasesPT = ls("obrigado|bom dia|onde fica a estação|queria um café|quanto custa|até amanhã|a conta, por favor|não percebo|parabéns|boa noite|com licença|que horas são|amo-te|o livro está em cima da mesa|saúde|desculpa|pão|água|amigo|estou perdido|fala português|um bilhete para <c>|delicioso|abre a janela|está a chover|borboleta|biblioteca")

	langsEN = ls("Portuguese|English|Spanish|French|German|Italian|Dutch|portuguese|english|spanish|french|german|italian")
	langsPT = ls("português|inglês|espanhol|francês|alemão|italiano|neerlandês")

	listsEN = ls("shopping list|to-do list|groceries|grocery list|work list|home list|packing list|list for the trip|weekend list|errands")
	listsPT = ls("lista de compras|lista de tarefas|lista das compras|lista do trabalho|lista da casa|lista da viagem|lista do fim de semana|lista de recados")

	// (old books, long out of copyright)
	books = ls("Dom Casmurro|Os Maias|Pride and Prejudice|Moby Dick|Mensagem|Frankenstein|Dracula|Jane Eyre|A Cidade e as Serras|The Odyssey|Dubliners|Emma|Walden|O Primo Basílio|Great Expectations|Middlemarch|Os Lusíadas|Treasure Island|Persuasion|The Time Machine")

	didEN = ls("went for a run|meditated|drank water|read for 20 minutes|took my vitamins|did my stretches|walked the dog|practised the piano|went to the gym|did my exercises|flossed|went for a walk|studied Portuguese|did yoga|wrote in my journal|ran 5 km|drank my water|took my pills|did my push-ups|went swimming")
	didPT = ls("fui correr|meditei|bebi água|li 20 minutos|tomei as vitaminas|fiz os alongamentos|passeei o cão|toquei piano|fui ao ginásio|fiz os exercícios|usei o fio dentário|fui dar uma volta|estudei inglês|fiz ioga|escrevi no diário|corri 5 km|bebi a minha água|tomei os comprimidos|fiz as flexões|fui nadar")

	habitsEN = ls("meditation|running|reading|water|vitamins|stretching|piano practice|the walk|the gym|yoga|flossing|my exercises|journaling|push-ups|swimming")
	habitsPT = ls("a meditação|a corrida|a leitura|a água|as vitaminas|os alongamentos|o piano|a caminhada|o ginásio|o ioga|o fio dentário|os exercícios|o diário|as flexões|a natação")

	unitPairsEN = ls("miles>km|km>miles|pounds>kilos|kilos>pounds|euros>dollars|dollars>euros|inches>cm|cm>inches|feet>metres|ounces>grams|cups>ml|fahrenheit>celsius|celsius>fahrenheit|litres>gallons|grams>ounces|pounds>euros|hours>minutes|metres>feet|kg>lb|yards>metres")
	unitPairsPT = ls("milhas>km|km>milhas|libras>quilos|quilos>libras|euros>dólares|dólares>euros|polegadas>cm|cm>polegadas|pés>metros|onças>gramas|chávenas>ml|fahrenheit>celsius|celsius>fahrenheit|litros>galões|gramas>onças|libras>euros|horas>minutos|metros>pés")

	numsEN = ls("five|ten|fifteen|twenty|thirty|forty five|two|three|four|six|eight|twelve|twenty five|ninety|sixty")
	numsPT = ls("cinco|dez|quinze|vinte|trinta|quarenta e cinco|dois|três|quatro|seis|oito|doze|vinte e cinco|noventa|sessenta")

	daysEN   = ls("Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|monday|friday|sunday|Mon|Fri|Sat|Tue|Wed|Thu")
	daysPT   = ls("segunda|terça|quarta|quinta|sexta|sábado|domingo") // (the first five take "-feira")
	monthsEN = ls("January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec")
	monthsPT = ls("janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro")

	placesEN  = ls("Lisbon|Porto|London|Paris|Madrid|Faro|Coimbra|Berlin|Rome|New York|Braga|Funchal|Amsterdam|Dublin|Barcelona|Évora|Sintra|Edinburgh|Vienna|Tokyo")
	placesPT  = ls("Lisboa|Londres|Paris|Madrid|Faro|Coimbra|Berlim|Roma|Nova Iorque|Braga|Amesterdão|Dublin|Barcelona|Évora|Sintra|Edimburgo|Viena|Tóquio|Aveiro|Viseu|Setúbal|Guimarães")
	placesPTo = ls("Porto|Funchal|Algarve|Alentejo|Minho|Rio de Janeiro|Gerês|Cairo")

	feelEN = ls("sad|happy|tired|a bit down|lonely|anxious|great|bored|nervous|grateful|lost|calm|stressed|proud|a little low|worried|excited|fed up|homesick|restless")
	feelPT = ls("triste|feliz|cansado|um bocado em baixo|sozinha|ansioso|ótimo|aborrecida|nervoso|grato|perdida|calmo|stressada|orgulhoso|um pouco em baixo|preocupado|entusiasmada|farto|com saudades|inquieto")

	leadsEN = ls("please|hey|ok|kindle,|hi,|hey kindle,|so,|um,|hey,|ok so")
	leadsPT = ls("por favor|olha,|ok|kindle,|olá,|ei,|então,|bem,|ora bem,")
	tailsEN = ls("please|thanks|thank you|if you can|now|ok|for me|when you can")
	tailsPT = ls("por favor|obrigado|obrigada|se faz favor|já agora|ok|se puderes|sff")
)

func init() {
	pat("task", "en", `
remind me to {what:task}
remind me to {what:task} {when}
remind me {when} to {what:task}
{when} remind me to {what:task}
remind me about {what:event} {when}
I need to {what:task}
I need to {what:task} {when}
I have to {what:task} {when}
I must {what:task} {when:date}
I should {what:task}
don't let me forget to {what:task}
don't forget to {what:task} {when}
remember to {what:task}
remember to {what:task} {when}
add {what:task} to my to-do list
add {what:task} to my tasks
add {what:buy} to the {list}
add {what:buy} to my {list}
put {what:buy} on the {list}
put {what:task} on my list for {when:bare}
task {what:task}
task {what:task} {when}
todo {what:task} {when:date}
to-do: {what:task}
new task: {what:task}
new task {what:task} {when}
{what:task} {when}
{what:task}, {when}
{what:task}
we're out of {what:buy}
we need {what:buy}
need {what:buy} from the shop
can you remind me to {what:task} {when}
could you remind me to {what:task}
please add {what:task} to my list
make sure I {what:task} {when}
set a reminder to {what:task} {when}
set a reminder for {when:bare}: {what:task}
reminder: {what:task} {when}
I want to {what:task} {when:date}
`)
	pat("task", "pt", `
lembra-me de {what:task}
lembra-me de {what:task} {when}
lembra-me {when} de {what:task}
{when} lembra-me de {what:task}
lembra-me que tenho de {what:task} {when}
tenho de {what:task}
tenho de {what:task} {when}
tenho que {what:task} {when}
preciso de {what:task} {when}
preciso de {what:task}
não me deixes esquecer de {what:task}
não te esqueças de me lembrar de {what:task} {when}
adiciona {what:task} às minhas tarefas
adiciona {what:buy} à {list}
acrescenta {what:buy} à {list}
põe {what:buy} na {list}
junta {what:buy} à {list}
tarefa {what:task}
tarefa {what:task} {when}
tarefa: {what:task} {when:date}
nova tarefa: {what:task}
nova tarefa {what:task} {when}
{what:task} {when}
{what:task}, {when}
{what:task}
já não há {what:buy}
precisamos de {what:buy}
falta {what:buy}
podes lembrar-me de {what:task} {when}
cria um lembrete para {what:task} {when}
lembrete: {what:task} {when}
quero {what:task} {when:date}
devo {what:task} {when:date}
é preciso {what:task} {when}
avisa-me {when} para {what:task}
avisa-me para {what:task} {when}
põe {what:task} na minha lista para {when:bare}
`)
	pat("event", "en", `
{what:event} {when}
{what:event} {when:date} {when:time}
{when} {what:event}
{what:event} {when} in {place}
add {what:event} to my calendar {when}
add {what:event} to the calendar for {when:bare}
schedule {what:event} {when}
schedule {what:event} for {when:bare}
I have {what:event} {when}
I've got {what:event} {when}
new event: {what:event} {when}
event {what:event} {when}
put {what:event} in the calendar {when}
put {what:event} in my calendar for {when:bare}
book {what:event} for {when:bare}
appointment: {what:event} {when}
create an event for {what:event} {when}
{what:event} is {when}
there is {what:event} {when}
calendar: {what:event} {when}
mark {what:event} in my calendar {when}
set up {what:event} {when}
plan {what:event} {when}
we have {what:event} {when} in {place}
add an event {when}: {what:event}
{when:date} I have {what:event} {when:time}
save the date: {what:event} {when:date}
`)
	pat("event", "pt", `
{what:event} {when}
{what:event} {when:date} {when:time}
{when} {what:event}
{what:event} {when} em {place}
adiciona {what:event} ao calendário {when}
marca {what:event} {when}
marca {what:event} para {when:bare}
agenda {what:event} para {when:bare}
tenho {what:event} {when}
novo evento: {what:event} {when}
evento {what:event} {when}
põe {what:event} no calendário {when}
põe {what:event} na agenda para {when:bare}
cria um evento para {what:event} {when}
{what:event} é {when}
há {what:event} {when}
calendário: {what:event} {when}
aponta na agenda {what:event} {when}
temos {what:event} {when} em {place}
{when:date} tenho {what:event} {when:time}
combinei {what:event} {when}
fica marcado {what:event} {when}
`)
	pat("note", "en", `
note {what:note}
note: {what:note}
note that {what:note}
take a note: {what:note}
take a note that {what:note}
write down that {what:note}
write this down: {what:note}
write down {what:note}
new note {what:note}
new note: {what:note}
make a note that {what:note}
make a note: {what:note}
jot down {what:note}
remember that {what:note}
save this: {what:note}
keep in mind that {what:note}
add a note: {what:note}
add a note saying {what:note}
can you note that {what:note}
please write down that {what:note}
for my notes: {what:note}
memo: {what:note}
`)
	pat("note", "pt", `
nota {what:note}
nota: {what:note}
aponta que {what:note}
aponta aí: {what:note}
toma nota: {what:note}
toma nota que {what:note}
anota que {what:note}
anota: {what:note}
escreve que {what:note}
escreve isto: {what:note}
nova nota {what:note}
nova nota: {what:note}
faz uma nota: {what:note}
lembra-te que {what:note}
guarda isto: {what:note}
não te esqueças que {what:note}
adiciona uma nota: {what:note}
podes apontar que {what:note}
para as minhas notas: {what:note}
memorando: {what:note}
regista que {what:note}
`)
	pat("timer", "en", `
timer {dur}
timer for {dur}
set a timer for {dur}
set a {dur} timer
{dur} timer
start a timer for {dur}
start a timer of {dur}
count down {dur}
countdown {dur}
time {dur} for {what:food}
{dur} for {what:food}
set a timer for {dur} for {what:food}
timer {dur} {what:food}
{what:food} timer {dur}
put {dur} on the clock
give me {dur}
tell me when {dur} have passed
let me know in {dur}
start the timer: {dur}
can you time {dur}
I need a timer for {dur}
{dur}
stopwatch for {dur}
egg timer {dur}
`)
	pat("timer", "pt", `
temporizador {dur}
temporizador de {dur}
põe um temporizador de {dur}
põe o temporizador para {dur}
cronómetro de {dur}
conta {dur}
contagem decrescente de {dur}
{dur} para {what:food}
temporizador de {dur} para {what:food}
marca {dur} para {what:food}
avisa-me daqui a {dur}
avisa-me quando passarem {dur}
dá-me {dur}
inicia um temporizador de {dur}
começa a contar {dur}
preciso de um temporizador de {dur}
{dur}
conta {dur} para {what:food}
timer {dur}
timer de {dur}
`)
	pat("alarm", "en", `
wake me {when:time}
wake me up {when:time}
wake me up {when:time} {when:date}
wake me {when:date} {when:time}
alarm {when:time}
set an alarm {when:time}
set an alarm for {when:bare}
alarm for {when:bare}
alarm {when:date} {when:time}
{when:date} wake me {when:time}
I need to get up {when:time}
I want to wake up {when:time} {when:date}
get me up {when:time}
new alarm {when:time}
set the alarm for {when:bare}
can you wake me {when:time}
alarm clock {when:time}
set my alarm {when:time}
morning alarm {when:time}
ring {when:time}
I have to be up {when:time} {when:date}
`)
	pat("alarm", "pt", `
acorda-me {when:time}
acorda-me {when:time} {when:date}
acorda-me {when:date} {when:time}
alarme {when:time}
põe um alarme {when:time}
põe o despertador para {when:bare}
despertador {when:time}
despertador para {when:bare}
alarme para {when:bare}
{when:date} acorda-me {when:time}
tenho de me levantar {when:time}
quero acordar {when:time} {when:date}
novo alarme {when:time}
podes acordar-me {when:time}
toca {when:time}
marca o despertador para {when:bare}
preciso de acordar {when:time}
`)
	pat("agenda", "en", `
what do I have {when:date}
what do I have {when:date}?
what's on my calendar {when:date}
what's on {when:date}
what is on the calendar {when:date}?
am I free {when}
am I free {when}?
do I have anything {when}
what's next
what's next on my calendar?
what's my next appointment
my schedule for {when:bare}
my schedule {when:date}
show my calendar
show me {when:date}
agenda
agenda {when:date}
agenda for {when:bare}
when is my next meeting?
when is {what:event}?
when is {what:event}
what time is {what:event} {when:date}?
any appointments {when:date}?
anything on {when:tonight}?
what's happening {when:date}
what have I got {when:date}
how does {when:bare} look?
is there anything in my calendar {when:date}
my day
what's my day like {when:date}?
what am I doing {when}?
events {when:date}
upcoming events
what's coming up this week
`)
	pat("agenda", "pt", `
o que tenho {when:date}
o que tenho {when:date}?
o que é que tenho {when:date}?
o que há no calendário {when:date}
o que está na agenda {when:date}?
estou livre {when}?
tenho alguma coisa {when}?
tenho alguma coisa marcada {when}
o que vem a seguir?
qual é o meu próximo compromisso
a minha agenda para {when:bare}
a minha agenda {when:date}
mostra o calendário
mostra-me {when:date}
agenda
agenda {when:date}
agenda de {when:bare}
quando é a minha próxima reunião?
quando é {what:event}?
quando é que tenho {what:event}
a que horas é {what:event} {when:date}?
há compromissos {when:date}?
o que se passa {when:date}
como está {when:bare}?
o meu dia
como é o meu dia {when:date}?
o que vou fazer {when}?
eventos {when:date}
próximos eventos
o que há esta semana
`)
	pat("tasks", "en", `
what's on my to-do list
what's on my to-do list?
what do I have to do {when:date}
what do I have to do {when:date}?
what do I need to do {when:date}
show my tasks
show me my tasks for {when:bare}
my tasks
tasks
to-do list
what's left to do?
what's left on the {list}
what is on the {list}?
what's on my {list}
show the {list}
show me the {list}
read me the {list}
anything due {when:date}?
what's due {when:date}
what's overdue?
which tasks are overdue
how many tasks do I have left?
what should I do first?
what's on my list
my to-dos
list my tasks
open tasks
what do I still have to do
pending tasks
did I finish everything?
what do I need to buy?
anything overdue?
anything left to do?
what's on my list for {when:bare}
`)
	pat("tasks", "pt", `
o que está na minha lista de tarefas
o que está na lista?
o que tenho para fazer {when:date}
o que tenho para fazer {when:date}?
o que é que tenho de fazer {when:date}
o que preciso de fazer {when:date}?
mostra as minhas tarefas
mostra-me as tarefas de {when:bare}
as minhas tarefas
tarefas
lista de tarefas
o que falta fazer?
o que falta na {list}
o que está na {list}?
mostra a {list}
lê-me a {list}
o que vence {when:date}?
o que está atrasado?
que tarefas estão em atraso
quantas tarefas me faltam?
o que faço primeiro?
o que há na minha lista
os meus afazeres
lista as minhas tarefas
tarefas por fazer
o que ainda tenho de fazer
tarefas pendentes
já acabei tudo?
o que preciso de comprar?
o que tenho de comprar
há tarefas em atraso?
tenho alguma tarefa em atraso
alguma coisa por fazer?
`)
	pat("weather", "en", `
weather
the weather
weather {when:date}
weather in {place}
weather in {place} {when:date}
what's the weather
what's the weather like?
what's the weather like {when:date}?
what's the weather like in {place}?
how's the weather {when:date}
will it rain {when:date}?
will it rain {when}
is it going to rain {when:date}?
is it raining?
is it going to be sunny {when:date}
do I need an umbrella {when:date}?
do I need a coat {when:tonight}?
should I take an umbrella?
how hot will it be {when:date}?
how cold is it outside?
is it cold outside
what's the temperature?
temperature {when:date}
temperature in {place}
forecast
forecast for {when:bare}
forecast for {place}
the forecast for {place} {when:date}
is it windy {when:date}?
will it snow {when:date}
what will the weather be {when:date} in {place}?
rain {when:date}?
sunny {when:date}?
can I hang the washing outside {when:date}?
is it a good day for the beach?
how's it looking outside
when will it stop raining?
`)
	pat("weather", "pt", `
tempo
o tempo
meteorologia
tempo {when:date}
tempo em {place}
tempo em {place} {when:date}
tempo no {placeo}
como está o tempo
como está o tempo?
como vai estar o tempo {when:date}?
como está o tempo em {place}?
que tempo vai fazer {when:date}
que tempo faz no {placeo} {when:date}?
vai chover {when:date}?
vai chover {when}
está a chover?
vai estar sol {when:date}
preciso de guarda-chuva {when:date}?
preciso de casaco {when:tonight}?
levo guarda-chuva?
vai estar calor {when:date}?
está frio lá fora?
qual é a temperatura?
temperatura {when:date}
temperatura em {place}
previsão
previsão para {when:bare}
previsão para {place}
a previsão do tempo para {place} {when:date}
vai estar vento {when:date}?
vai nevar {when:date}
chuva {when:date}?
sol {when:date}?
posso estender a roupa lá fora {when:date}?
está bom para a praia?
quando para de chover?
quantos graus estão?
vai fazer frio {when:date}?
`)
	pat("define", "en", `
define {what:word}
definition of {what:word}
what does {what:word} mean
what does {what:word} mean?
what is the meaning of {what:word}?
meaning of {what:word}
what's the meaning of {what:word}
{what:word} meaning
{what:word} definition
what's the definition of {what:word}?
look up the word {what:word}
dictionary {what:word}
what does the word {what:word} mean?
explain the word {what:word}
synonym for {what:word}
synonyms of {what:word}
another word for {what:word}
how do you spell {what:word}?
what is a synonym of {what:word}
I don't know the word {what:word}
the word {what:word}
dict {what:word}
can you define {what:word}?
tell me what {what:word} means
where does the word {what:word} come from?
etymology of {what:word}
`)
	pat("define", "pt", `
define {what:word}
definição de {what:word}
o que significa {what:word}
o que significa {what:word}?
o que quer dizer {what:word}?
qual é o significado de {what:word}?
significado de {what:word}
{what:word} significado
{what:word} definição
procura a palavra {what:word}
dicionário {what:word}
o que quer dizer a palavra {what:word}?
explica a palavra {what:word}
sinónimo de {what:word}
sinónimos de {what:word}
outra palavra para {what:word}
como se escreve {what:word}?
não conheço a palavra {what:word}
a palavra {what:word}
podes definir {what:word}?
diz-me o que significa {what:word}
de onde vem a palavra {what:word}?
etimologia de {what:word}
que significa {what:word}
`)
	pat("wiki", "en", `
wiki {what:topic}
wikipedia {what:topic}
look up {what:topic}
look up {what:topic} on Wikipedia
who was {what:topic}?
who is {what:topic}
who was {what:topic}
what is {what:topic}?
what is {what:topic}
what are {what:topic}?
tell me about {what:topic}
search Wikipedia for {what:topic}
find out about {what:topic}
I want to read about {what:topic}
article about {what:topic}
the article on {what:topic}
info on {what:topic}
information about {what:topic}
where is {what:topic}?
when was {what:topic}?
history of {what:topic}
what do you know about {what:topic}?
{what:topic} wikipedia
{what:topic} wiki
more about {what:topic}
can you look up {what:topic}?
show me the page about {what:topic}
read about {what:topic}
`)
	pat("wiki", "pt", `
wiki {what:topic}
wikipédia {what:topic}
procura {what:topic} na Wikipédia
quem foi {what:topic}?
quem é {what:topic}
quem foi {what:topic}
o que é {what:topic}?
o que é {what:topic}
o que são {what:topic}?
fala-me de {what:topic}
fala-me sobre {what:topic}
procura na Wikipédia {what:topic}
quero ler sobre {what:topic}
artigo sobre {what:topic}
o artigo sobre {what:topic}
informação sobre {what:topic}
onde fica {what:topic}?
quando foi {what:topic}?
história de {what:topic}
o que sabes sobre {what:topic}?
{what:topic} wikipédia
{what:topic} wiki
mais sobre {what:topic}
podes procurar {what:topic} na Wikipédia?
mostra-me a página sobre {what:topic}
ler sobre {what:topic}
`)
	pat("calc", "en", `
how much is {what:expr}
how much is {what:expr}?
what is {what:expr}?
what's {what:expr}
calculate {what:expr}
compute {what:expr}
{what:expr}
{what:expr}?
convert {what:expr}
work out {what:expr}
what does {what:expr} make?
can you calculate {what:expr}?
{what:expr} equals?
calc {what:expr}
tell me {what:expr}
what is {what:expr} equal to
how many {what:conv}?
how many {what:conv}
`)
	pat("calc", "pt", `
quanto é {what:expr}
quanto é {what:expr}?
quanto dá {what:expr}?
quanto são {what:expr}
calcula {what:expr}
{what:expr}
{what:expr}?
converte {what:expr}
faz a conta: {what:expr}
qual é o resultado de {what:expr}?
podes calcular {what:expr}?
{what:expr} dá quanto?
diz-me quanto é {what:expr}
quantos {what:conv}?
quantas {what:conv}
`)
	pat("find", "en", `
find my note about {what:query}
find the note about {what:query}
where is my note about {what:query}?
where did I write about {what:query}?
where did I put {what:query}?
search for {what:query}
search my notes for {what:query}
search {what:query}
find {what:query}
find {what:query} in my notes
which book mentioned {what:query}?
which book talks about {what:query}
look for {what:query} in my highlights
the note about {what:query}
my notes about {what:query}
what did I write about {what:query}?
what did I note about {what:query}
do I have a note about {what:query}?
did I save anything about {what:query}?
show me everything about {what:query}
anything about {what:query} in my notes?
highlights about {what:query}
find the highlight about {what:query}
what was that note about {what:query}?
in which note did I mention {what:query}
I wrote something about {what:query}, where is it?
find in my books: {what:query}
what do my notes say about {what:query}?
look through my notes for {what:query}
`)
	pat("find", "pt", `
procura a minha nota sobre {what:query}
encontra a nota sobre {what:query}
onde está a minha nota sobre {what:query}?
onde é que escrevi sobre {what:query}?
onde pus {what:query}?
procura {what:query}
procura nas minhas notas {what:query}
pesquisa {what:query} nas notas
pesquisa {what:query}
encontra {what:query}
que livro falava de {what:query}?
em que livro aparece {what:query}
procura {what:query} nos destaques
a nota sobre {what:query}
as minhas notas sobre {what:query}
o que escrevi sobre {what:query}?
o que apontei sobre {what:query}
tenho alguma nota sobre {what:query}?
guardei alguma coisa sobre {what:query}?
mostra-me tudo sobre {what:query}
há alguma coisa sobre {what:query} nas minhas notas?
destaques sobre {what:query}
qual era a nota sobre {what:query}?
em que nota falei de {what:query}
escrevi qualquer coisa sobre {what:query}, onde está?
o que dizem as minhas notas sobre {what:query}?
`)
	pat("open", "en", `
open {what:app}
open {what:app}, please
go to {what:app}
launch {what:app}
start {what:app}
take me to {what:app}
{what:app}
I want {what:app}
switch to {what:app}
bring up {what:app}
can you open {what:app}?
open up {what:app}
let me see {what:app}
go to the app {what:app}
open the app {what:app}
app {what:app}
`)
	pat("open", "pt", `
abre {what:app}
abre {what:app}, por favor
vai para {what:app}
inicia {what:app}
leva-me para {what:app}
{what:app}
quero {what:app}
muda para {what:app}
podes abrir {what:app}?
abrir {what:app}
deixa-me ver {what:app}
abre a aplicação {what:app}
aplicação {what:app}
`)
	pat("light", "en", `
brightness {what:level}
set the brightness to {what:level}
set the light to {what:level}
light {what:level}
light to {what:level}
turn the light up
turn the light down
turn up the brightness
turn down the brightness
brighter
dimmer
a bit brighter
a little dimmer
make the screen brighter
make the screen dimmer
make it brighter
light off
light on
turn off the light
turn on the light
turn the light off
switch the light on
it's too bright
it's too dark
too bright
I can't see the screen
more light
less light
max brightness
full brightness
lowest brightness
front light {what:level}
front light off
dim the screen
dim the light
increase the brightness
decrease the brightness
lower the light
raise the brightness to {what:level}
backlight {what:level}
backlight off
`)
	pat("light", "pt", `
brilho {what:level}
põe o brilho a {what:level}
põe a luz a {what:level}
luz {what:level}
luz a {what:level}
aumenta a luz
baixa a luz
aumenta o brilho
diminui o brilho
mais claro
mais brilho
um pouco mais de luz
um bocadinho menos de luz
põe o ecrã mais claro
luz apagada
desliga a luz
liga a luz
apaga a luz
acende a luz
está demasiado claro
está muito escuro
não vejo o ecrã
mais luz
menos luz
brilho no máximo
brilho no mínimo
luz frontal {what:level}
luz frontal desligada
escurece o ecrã
reduz o brilho
sobe o brilho para {what:level}
baixa o brilho para {what:level}
luz no máximo
`)
	pat("theme", "en", `
dark mode
dark
dark theme
night mode
switch to dark mode
switch to dark
turn on dark mode
turn off dark mode
light mode
light theme
paper theme
paper
paper mode
high contrast
high contrast mode
switch to high contrast
invert the screen
invert colours
white on black
black on white
make it dark
make the screen black
go dark
use the dark theme
use the light theme
change the theme to dark
change the theme
ink theme
ink mode
switch to paper
back to the normal theme
day mode
enable night mode
disable night mode
`)
	pat("theme", "pt", `
modo escuro
escuro
tema escuro
modo noturno
muda para o modo escuro
muda para escuro
liga o modo escuro
desliga o modo escuro
modo claro
tema claro
tema papel
papel
alto contraste
modo de alto contraste
muda para alto contraste
inverte o ecrã
inverte as cores
branco sobre preto
preto sobre branco
põe escuro
põe o ecrã preto
usa o tema escuro
usa o tema claro
muda o tema para escuro
muda o tema
tema tinta
volta ao tema normal
modo dia
ativa o modo noturno
desativa o modo noturno
`)
	pat("wifi", "en", `
wifi on
wifi off
wi-fi on
wi-fi off
turn on the wifi
turn off the wifi
turn the wifi on
turn the wi-fi off
switch on the wifi
switch off wifi
enable wifi
disable wifi
enable wi-fi
disable the wi-fi
connect to the internet
connect to wifi
disconnect from wifi
disconnect
go offline
go online
airplane mode
airplane mode on
flight mode
switch off wireless
wireless off
wireless on
turn off the internet
internet off
internet on
stop the wifi
I want to be offline
get online
kill the wifi
is the wifi on?
am I connected?
am I online?
`)
	pat("wifi", "pt", `
wifi ligado
wifi desligado
liga o wifi
desliga o wifi
liga o wi-fi
desliga o wi-fi
ativa o wifi
desativa o wifi
liga a internet
desliga a internet
liga-te à internet
liga-te ao wifi
desliga-te do wifi
fica offline
fica online
modo de avião
modo de voo
modo avião ligado
desliga a rede sem fios
rede sem fios desligada
internet desligada
internet ligada
para o wifi
quero ficar offline
o wifi está ligado?
estou ligado à internet?
estou online?
wi-fi on
wi-fi off
corta o wifi
`)
	pat("read", "en", `
continue my book
continue reading
go on with my book
go on reading
open my book
back to my book
keep reading
where was I?
where was I in my book
resume reading
resume my book
read
let's read
I want to read
read {what:book}
open {what:book}
continue {what:book}
open the book {what:book}
start reading {what:book}
go back to {what:book}
take me to my book
my book
my current book
the book I'm reading
pick up where I left off
carry on reading
continue where I stopped
read my book
let me read {what:book}
last book
`)
	pat("read", "pt", `
continua o meu livro
continuar a ler
continua a leitura
abre o meu livro
volta ao meu livro
continua a ler
onde é que eu ia?
onde ia no livro
retoma a leitura
retoma o meu livro
ler
vamos ler
quero ler
ler {what:book}
abre {what:book}
continua {what:book}
abre o livro {what:book}
começa a ler {what:book}
volta a {what:book}
leva-me ao meu livro
o meu livro
o livro que estou a ler
continua onde parei
segue com a leitura
ler o meu livro
deixa-me ler {what:book}
último livro
quero ler {what:book}
`)
	pat("focus", "en", `
focus
start a focus session
start focus
focus for {dur}
focus session of {dur}
start a focus session of {dur}
pomodoro
start a pomodoro
pomodoro of {dur}
a {dur} pomodoro
I need to concentrate
I need to concentrate for {dur}
I need to focus for {dur}
help me focus
do not disturb for {dur}
do not disturb
focus mode
focus mode for {dur}
deep work for {dur}
let me work for {dur}
start a work session of {dur}
time to focus
start focusing
block {dur} to focus
study session of {dur}
I want to study for {dur}
`)
	pat("focus", "pt", `
foco
inicia uma sessão de foco
começa o foco
foco durante {dur}
sessão de foco de {dur}
inicia uma sessão de foco de {dur}
pomodoro
começa um pomodoro
pomodoro de {dur}
um pomodoro de {dur}
preciso de me concentrar
preciso de me concentrar durante {dur}
preciso de foco por {dur}
ajuda-me a concentrar
não incomodar durante {dur}
não incomodar
modo de foco
modo de foco por {dur}
trabalho concentrado durante {dur}
deixa-me trabalhar {dur}
começa uma sessão de trabalho de {dur}
hora de concentrar
sessão de estudo de {dur}
quero estudar durante {dur}
`)
	pat("translate", "en", `
translate {what:phrase} to {lang}
translate {what:phrase} into {lang}
translate {what:phrase}
how do you say {what:phrase} in {lang}?
how do you say {what:phrase} in {lang}
how do I say {what:phrase} in {lang}?
what is {what:phrase} in {lang}?
what's {what:phrase} in {lang}
{what:phrase} in {lang}
say {what:phrase} in {lang}
{what:phrase} to {lang}
translation of {what:phrase}
translation of {what:phrase} in {lang}
in {lang}: {what:phrase}
what does {what:phrase} mean in {lang}?
how would you say {what:phrase} in {lang}?
translate to {lang}: {what:phrase}
translate this to {lang}: {what:phrase}
can you translate {what:phrase} into {lang}?
{lang} for {what:phrase}
what's the {lang} word for {what:phrase}?
the {lang} for {what:phrase}
put {what:phrase} into {lang}
`)
	pat("translate", "pt", `
traduz {what:phrase} para {lang}
traduz {what:phrase}
como se diz {what:phrase} em {lang}?
como se diz {what:phrase} em {lang}
como digo {what:phrase} em {lang}?
o que é {what:phrase} em {lang}?
{what:phrase} em {lang}
diz {what:phrase} em {lang}
{what:phrase} para {lang}
tradução de {what:phrase}
tradução de {what:phrase} em {lang}
em {lang}: {what:phrase}
o que quer dizer {what:phrase} em {lang}?
como dirias {what:phrase} em {lang}?
traduz para {lang}: {what:phrase}
traduz isto para {lang}: {what:phrase}
podes traduzir {what:phrase} para {lang}?
qual é a palavra em {lang} para {what:phrase}?
passa {what:phrase} para {lang}
`)
	pat("lock", "en", `
lock
lock the kindle
lock the screen
lock it
go to sleep
sleep
sleep now
turn off the screen
screen off
standby
lock the device
put the kindle to sleep
time to sleep, lock
lock up
lock my kindle
switch off the screen
I'm done, lock
lock now
sleep mode
close everything and lock
that's it for today, lock the kindle
turn yourself off
`)
	pat("lock", "pt", `
bloqueia
bloqueia o kindle
bloqueia o ecrã
bloquear
vai dormir
dormir
desliga o ecrã
ecrã desligado
suspende
bloqueia o aparelho
põe o kindle a dormir
tranca
tranca o kindle
apaga o ecrã
acabei, bloqueia
bloqueia agora
modo de suspensão
fecha tudo e bloqueia
por hoje é tudo, bloqueia o kindle
desliga-te
`)
	pat("habit", "en", `
I {what:did}
I {what:did} today
I just {what:did}
just {what:did}
I {what:did} this morning
mark {what:habit} as done
mark {what:habit} done
{what:habit} done
{what:habit} is done
done with {what:habit} for today
done with {what:habit}
log {what:habit}
log that I {what:did}
I did my {what:habit}
I did my {what:habit} today
tick off {what:habit}
check off {what:habit}
I finished {what:habit}
I've done {what:habit}
habit {what:habit} done
count {what:habit} for today
today I {what:did}
add one to {what:habit}
I completed {what:habit}
`)
	pat("habit", "pt", `
{what:did}
hoje {what:did}
já {what:did}
{what:did} hoje
{what:did} de manhã
marca {what:habit} como feito
marca {what:habit} feito
{what:habit} feito
{what:habit} está feito
acabei {what:habit} por hoje
acabei {what:habit}
regista {what:habit}
regista que {what:did}
fiz {what:habit}
fiz {what:habit} hoje
risca {what:habit}
terminei {what:habit}
já fiz {what:habit}
hábito {what:habit} feito
conta {what:habit} hoje
soma um a {what:habit}
completei {what:habit}
`)
	pat("chat", "en", `
how are you
how are you?
tell me a joke
why is the sky blue?
what should I read next?
I'm bored
good morning
good night
thank you
thanks a lot
hello
hi there
what can you do?
who are you?
what's your name?
are you there?
write a poem about {what:topic}
tell me a story
tell me a story about {what:topic}
what do you think about {what:topic}?
explain {what:topic} to me like I'm five
why do cats purr?
how does a plane fly?
what is the meaning of life?
give me some advice
I feel sad today
I had a great day
I can't sleep
do you like books?
what's your favourite book?
recommend me a book
summarise this for me
help me write an email to <p>
how do I cook rice?
what should I cook tonight?
is it better to read in the morning or at night?
why is the sea salty?
can you help me?
I need help with my homework
let's talk
sing me a song
you are funny
I love this book
this chapter was sad
give me three ideas for the weekend
how do I learn Portuguese faster?
what's the difference between a virus and a bacterium?
make up a riddle
do you dream?
never mind
that's all
yes
no
maybe
ok
nothing
cancel
stop
bye
see you later
what do you mean?
why?
really?
are you sure?
I don't know
haha
cool
nice
say something
write a haiku about {what:topic}
how was your day?
do you get tired?
who made you?
tell me something interesting
surprise me
I'm hungry
I'm tired
motivate me
should I take the job?
what would you do?
help
why did the author end the book like that?
what is the best way to learn the piano?
write a short message to thank <p>
I am worried about tomorrow
what do you think of this chapter?
give me a quote for today
is coffee bad for you?
what happens if I never sleep?
I'm feeling {what:feel} today
I feel {what:feel}
I'm {what:feel}
I am {what:feel} today
feeling {what:feel}
I've been {what:feel} all week
today I feel {what:feel}
why do I feel {what:feel}?
I'm so {what:feel} right now
what can I do when I feel {what:feel}?
do you ever feel {what:feel}?
talk to me, I'm {what:feel}
how do {what:topic} work?
why are {what:topic} so famous?
what would happen without {what:topic}?
which is better, tea or coffee?
do you think I read too much?
what did you think of the ending?
that made me laugh
you're right
I disagree
let's play a game
ask me a question
how old are you?
where do you live?
I finished my book!
I can't decide what to do
`)
	pat("chat", "pt", `
como estás
como estás?
conta-me uma anedota
porque é que o céu é azul?
o que devo ler a seguir?
estou aborrecido
bom dia
boa noite
obrigado
muito obrigada
olá
olá, tudo bem?
que sabes fazer?
quem és tu?
como te chamas?
estás aí?
escreve um poema sobre {what:topic}
conta-me uma história
conta-me uma história sobre {what:topic}
o que achas de {what:topic}?
explica-me {what:topic} como se eu tivesse cinco anos
porque é que os gatos ronronam?
como é que um avião voa?
qual é o sentido da vida?
dá-me um conselho
hoje estou triste
tive um dia ótimo
não consigo dormir
gostas de livros?
qual é o teu livro preferido?
recomenda-me um livro
resume-me isto
ajuda-me a escrever um email <ap>
como se coze arroz?
o que faço para o jantar?
é melhor ler de manhã ou à noite?
porque é que o mar é salgado?
podes ajudar-me?
preciso de ajuda com os trabalhos de casa
vamos conversar
canta-me uma canção
tens piada
adoro este livro
este capítulo foi triste
dá-me três ideias para o fim de semana
como aprendo inglês mais depressa?
inventa uma adivinha
tu sonhas?
esquece
é tudo
sim
não
talvez
ok
nada
cancela
para
adeus
até logo
o que queres dizer?
porquê?
a sério?
tens a certeza?
não sei
haha
fixe
boa
diz qualquer coisa
escreve um haiku sobre {what:topic}
como correu o teu dia?
quem te fez?
conta-me uma coisa interessante
surpreende-me
tenho fome
estou cansada
dá-me ânimo
devo aceitar o emprego?
o que farias tu?
ajuda
porque é que o autor acabou o livro assim?
qual é a melhor maneira de aprender piano?
escreve uma mensagem curta a agradecer <ap>
estou preocupado com amanhã
o que achas deste capítulo?
dá-me uma citação para hoje
o café faz mal?
hoje sinto-me {what:feel}
sinto-me {what:feel}
estou {what:feel}
hoje estou {what:feel}
ando {what:feel} esta semana
tenho andado {what:feel}
porque é que me sinto {what:feel}?
estou mesmo {what:feel} agora
o que posso fazer quando estou {what:feel}?
também te sentes {what:feel}?
fala comigo, estou {what:feel}
como funcionam {what:topic}?
porque é que {what:topic} são tão famosos?
o que aconteceria sem {what:topic}?
o que é melhor, chá ou café?
achas que leio demasiado?
o que achaste do final?
isso fez-me rir
tens razão
não concordo
vamos jogar um jogo
faz-me uma pergunta
quantos anos tens?
onde vives?
acabei o meu livro!
não consigo decidir o que fazer
`)
}
