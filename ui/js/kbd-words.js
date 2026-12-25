/*
 * The keyboard's built-in English words, most common first — kbd-words.js
 *
 * The suggestion row completes the word being typed from these and from the
 * words the owner types often (learned on this Kindle, kv keyboard/learned).
 * Order is rank: earlier words win a tie.
 */
(function (KOS) {
  'use strict';
  KOS.keyboardWords = (
    'the be to of and a in that have I it for not on with he as you do at this but his by from they we say her she or ' +
    'an will my one all would there their what so up out if about who get which go me when make can like time no just ' +
    'him know take people into year your good some could them see other than then now look only come its over think also ' +
    'back after use two how our work first well way even new want because any these give day most us is are was were has ' +
    'had been am did does done doing said made went got going thing things very much more many such here where why ' +
    'still should through long down off before must between under never same another each those while last might great ' +
    'little own old right big high different small large next early young important few public bad able place every ' +
    'home again around world life hand part child eye woman man men women children week case point company number group ' +
    'problem fact today tomorrow yesterday tonight morning afternoon evening night always often sometimes usually maybe ' +
    'please thanks thank yes okay ok hello hi hey sorry sure really something nothing anything everything someone anyone ' +
    'everyone nobody somebody everybody already almost enough together without within during until since though although ' +
    'however perhaps quite rather instead whether either neither both once twice soon later ago away far near inside ' +
    'outside above below behind beside across along against among toward towards upon onto per via ' +
    "don't I'm it's can't won't didn't that's I'll you're I've isn't doesn't let's there's wasn't aren't couldn't " +
    "wouldn't shouldn't haven't hasn't we're they're you'll we'll he's she's what's I'd you've " +
    'find tell ask seem feel try leave call keep let begin help show hear play run move live believe hold bring happen ' +
    'write read provide sit stand lose pay meet include continue set learn change lead understand watch follow stop ' +
    'create speak spend grow open walk win offer remember love consider appear buy wait serve die send expect build stay ' +
    'fall cut reach kill remain suggest raise pass sell require report decide pull return explain hope develop carry ' +
    'break receive agree support hit produce eat cover catch draw choose cause point listen realize place close finish ' +
    'start started finished called asked wanted looked used worked seemed felt tried left kept began helped showed heard ' +
    'played moved lived believed brought happened wrote written read paid met included continued learned changed led ' +
    'understood watched followed stopped created spoke spent grew opened walked won offered remembered loved waited ' +
    'stayed fell reached remained passed sold returned decided explained hoped carried broke received agreed ate ' +
    'eaten caught drew chose thought knew known took taken came given gave saw seen found told become became ' +
    'making taking coming looking getting giving using working trying calling asking feeling seeing thinking ' +
    'reading writing playing running walking talking waiting watching learning sleeping eating cooking ' +
    'talk sleep cook clean wash drive ride fly swim sing dance laugh smile cry shop pick drop fix check plan visit ' +
    'travel share save send sent print sign join miss forget forgot remind reminder note notes list task tasks todo ' +
    'book books page pages chapter story stories word words letter letters line lines name names idea ideas question ' +
    'questions answer answers reason example examples problem problems result results kind kinds sort type ' +
    'school class student students teacher teachers study lesson lessons homework exam test project projects ' +
    'job jobs office meeting meetings team boss client clients email emails message messages phone call calls ' +
    'computer kindle screen app apps file files folder photo photos picture pictures video music song songs ' +
    'family friend friends mother father mom dad mum parents brother sister son daughter baby kids husband wife ' +
    'partner boyfriend girlfriend aunt uncle cousin grandma grandpa neighbour neighbor guest guests ' +
    'house room kitchen bedroom bathroom garden door window table chair bed floor wall roof car bus train plane bike ' +
    'street road city town country village shop store market bank hospital doctor dentist church park beach ' +
    'mountain river lake sea ocean forest island airport station hotel restaurant cafe coffee tea water milk ' +
    'bread butter cheese eggs egg rice pasta pizza soup salad fruit apple apples banana bananas orange lemon ' +
    'chicken fish meat beef pork vegetables potatoes tomatoes onions garlic sugar salt pepper oil chocolate cake ' +
    'cookies breakfast lunch dinner snack food drink wine beer juice dessert recipe groceries ' +
    'money price cost bill bills rent tax taxes card cash budget pay salary ' +
    'monday tuesday wednesday thursday friday saturday sunday weekend weekday ' +
    'january february march april may june july august september october november december ' +
    'spring summer autumn fall winter season holiday holidays vacation birthday party christmas easter ' +
    'hour hours minute minutes second seconds moment day days week weeks month months year years ' +
    'zero one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand ' +
    'million first second third fourth fifth half quarter dozen ' +
    'red blue green yellow black white grey gray brown pink purple ' +
    'happy sad tired busy free ready late early fine nice beautiful lovely amazing awesome wonderful ' +
    'terrible awful hard easy difficult simple quick slow fast hot cold warm cool wet dry clean dirty full empty ' +
    'cheap expensive rich poor strong weak heavy light dark bright quiet loud short tall low deep wide thin thick ' +
    'true false real fake safe dangerous healthy sick ill hungry thirsty angry afraid scared worried excited ' +
    'interesting boring funny serious strange weird normal special favourite favorite perfect possible impossible ' +
    'necessary available certain clear sure whole main final best better worse worst less least most ' +
    'health body head face hair eyes ears nose mouth teeth hands arm arms leg legs feet foot back heart blood ' +
    'pain headache cold flu medicine pills appointment exercise gym yoga run running walk walking ' +
    'weather rain sun sunny cloudy snow wind windy storm temperature degrees ' +
    'thing stuff way ways side end top bottom middle front center centre corner edge inside outside ' +
    'game games sport football soccer tennis team match film movie movies show series episode news newspaper ' +
    'magazine article blog post website internet online offline wifi password account login code ' +
    'love life death mind soul dream dreams hope fear peace war power force energy nature science history art ' +
    'language english spanish french german portuguese italian chinese japanese ' +
    'need needs needed want wants like likes liked love loves loved hate hates know knows think thinks ' +
    'feel feels make makes made take takes go goes gone get gets come comes see sees look looks ' +
    'better maybe probably actually basically especially exactly finally hopefully honestly obviously ' +
    'recently suddenly usually generally simply certainly definitely completely totally absolutely ' +
    'also too either else ever never always yet still just only even already soon now then today ' +
    'journal entry mood grateful gratitude goal goals habit habits focus progress review weekly daily ' +
    'remember important urgent priority deadline due schedule calendar event events agenda ' +
    'buy milk call mom pick up drop off pay bill book tickets clean room water plants take out trash ' +
    'birthday present gift gifts card cards flowers ' +
    'and or but so because if when while although unless whereas ' +
    'about above after again against all also although always among ' +
    'chapter novel author authors poem poems poetry quote quotes highlight highlights reading reader library ' +
    'question idea draft final version notes summary outline plan plans ' +
    'thank you thanks sorry please welcome congratulations cheers love ' +
    'organise organize organised organized arrange prepare repair replace remove add update delete ' +
    'information knowledge experience education government business service services system systems ' +
    'program programme market industry economy society community area areas region local national international ' +
    'social political economic personal private general special particular single common human natural ' +
    'student university college course courses degree research paper papers report reports data ' +
    'office manager director member members staff worker workers customer customers user users ' +
    'question order orders process level levels rate rates percent amount total value values ' +
    'state states issue issues policy law court police army party government minister president ' +
    'church god religion culture tradition festival ' +
    'animal animals dog dogs cat cats bird birds horse horses tree trees flower flowers grass plant plants ' +
    'stone sand rock fire air earth sky star stars moon sun light ' +
    'tired sleepy relaxed calm stressed anxious lonely proud glad grateful thankful lucky ' +
    'arrive arrived leave leaving depart travel trip journey flight ticket tickets passport luggage ' +
    'map address street number postcode zip direction directions left right straight north south east west ' +
    'yesterday today tomorrow tonight soon later now'
  ).split(' ');
})(window.KOS);
