// Reviewed portfolio copy. Models select IDs; this file owns every displayed fact.
import {PROFILE_FACTS} from './profile-facts.mjs';
import {GITHUB_ACTIVITY} from './github-activity-data.mjs';
export const CATALOG_VERSION='2026-11-09-approved-projects-1';
export const TOPICS=Object.freeze([
  {id:'projects',label:'Projects'}, {id:'career',label:'Work history'},
  {id:'writing',label:'Writing'},
  {id:'conversations',label:'Conversations'},
  {id:'contact',label:'Contact'},
  {id:'about',label:'About Bread'}, {id:'now',label:'Current focus'},
  {id:'approach',label:'How I work'}, {id:'personal',label:'Personal interests'},
]);
const entry=(id,category,title,detail,links=[],tags=[],date='',meta={})=>Object.freeze({id,category,title,detail,links,tags,date,...meta});
const link=(label,url,inlineText='')=>({label,url,...(inlineText?{inlineText}:{})});
const githubSince=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${GITHUB_ACTIVITY.firstDay}T00:00:00Z`));
export const FACTS=Object.freeze([
  entry("garmin-workbench",'projects',"Garmin Data Workbench",
    "A local Garmin archive that lets AI assistants explore sleep, activity and training history.",
    [link("Get started","https://github.com/0xBreadguy/garmin-data-workbench")],["Garmin","health","sleep","training","activity","data","AI","agents","MCP","charts","local archive","build"],'',{
    preview:{kind:"Data tool",description:"I built this to make Garmin data easier to work with outside the app. It keeps a local archive that an assistant can query, compare and turn into charts.",
      media:{type:'video',src:"/assets/media/garmin-workbench.mp4",poster:"/assets/media/garmin-workbench-poster.png",width:1080,height:1080,alt:"Garmin Data Workbench demo video"}}
  }),
  entry("blockworks-for-x",'projects',"Blockworks Research Extension",
    "Protocol metrics and research from Blockworks, right inside your X timeline.",
    [link("View the post","https://x.com/bread_/status/2119518990167146930")],["Blockworks","research","X","Twitter","Chrome","browser extension","crypto","protocol","metrics","build"],'',{
    preview:{kind:"Browser extension",description:"I built a Chrome extension that recognizes protocols in X posts and brings their Blockworks metrics into the timeline. Open a quick card or a side panel to dig deeper without losing your place.",
      media:{type:'video',src:"/assets/media/blockworks-for-x.mp4",poster:"/assets/media/blockworks-for-x-poster.jpg",width:1920,height:1080,alt:"Blockworks Research Extension demo video"}}
  }),
  entry("doublezero-atlas",'projects',"DoubleZero Atlas",
    "An interactive globe of where DoubleZero feeds enter the network and where they reach.",
    [link("Explore the atlas","https://dz-atlas.bread.build/")],["DoubleZero","00 Atlas","globe","data visualization","network","multicast","feeds","infrastructure","interactive","build"],'',{
    preview:{kind:"Interactive data visualization",description:"I built an atlas to make DoubleZero’s feed distribution easier to explore. Spin the globe, compare feed families and trace their reach across metros using public network data.",
      media:{type:'video',src:"/assets/media/doublezero-atlas.mp4",poster:"/assets/media/doublezero-atlas-poster.jpg",width:1280,height:720,alt:"DoubleZero Atlas demo video"}}
  }),
  entry("dprkaptcha",'projects',"DPRKaptcha",
    "A satirical CAPTCHA game with three increasingly ridiculous checks.",
    [link("Try the game","https://dprkaptcha.com/")],["game","CAPTCHA","satire","interactive","design","build"],'',{
    preview:{kind:"Satirical game",description:"I built a game around familiar CAPTCHA controls and absurd verification tests. Finish three challenges and get a shareable result.",
      media:{type:'video',src:"/assets/media/dprkaptcha.mp4",poster:"/assets/media/dprkaptcha-poster.png",width:1080,height:1350,alt:"DPRKaptcha demo video"}}
  }),
  entry('polymarkets','projects','How Many Polymarkets?','I designed and built this interactive tool to show what MegaETH’s capacity looks like in terms of Polymarket activity while they were expressing a move to their own chain.',[link('Try the tool','https://howmanypolymarkets.bread.build/'),link('View the post','https://x.com/bread_/status/2047887044740018426')],['blockchain','throughput','design','build','interactive','open source','educational','proud'],'',{
    preview:{kind:'Interactive tool',description:'Pick a chain and see how many Polymarkets its capacity could hold at once. I built it to make MegaETH’s throughput easier to understand.',
      media:{type:'video',src:'/assets/media/polymarkets.mp4',poster:'/assets/media/polymarkets-poster.jpg',width:1280,height:902,alt:'How Many Polymarkets? screen recording'}}
  }),
  entry("mega-domains",'projects',".MEGA Domains",
    "My first full stack app: .mega names and a subdomain marketplace on MegaETH.",
    [link("Explore the market","https://dotmega.domains/"),link("Source code","https://github.com/0xBreadguy/mega-names"),link("How I built it","https://x.com/bread_/status/2022737952825291226")],["naming","domains","marketplace","build","crypto"],'',{
    preview:{kind:"Naming app",description:"I built a naming app and subdomain marketplace for MegaETH. Search for a name, manage your onchain identity and create or sell subdomains.",
      media:{type:'video',src:"/assets/media/mega-domains.mp4",poster:"/assets/media/mega-domains-poster.jpg",width:1280,height:902,alt:".MEGA Domains demo video"}}
  }),
  entry('faucets','projects','Canonical asset faucets','I built these from start to finish, including contract deployment and tools for distributing tokens across the ecosystem so that developers had easy access to 1:1 tokens on testnet.',[link('See the launch','https://x.com/megaeth_devs/status/2055394220387770780')],['developer','tooling','contracts','faucet','distribution','build']),
  entry('documentation','projects','Developer documentation','I worked with the protocol team to revamp the docs with an AI lean, then maintained them after the move to GitBook.',[link('Documentation source','https://github.com/megaeth-labs/documentation')],['developer','documentation','technical writing','GitBook']),
  entry('native-vrf','projects','Native VRF','Noticing friction with developers needing randomness, I worked with the protocol team to implement native randomness based on drand.',[link('See the launch','https://x.com/megaeth_devs/status/2051860553568850018')],['developer','randomness','drand','tooling']),
  entry('evm-charge','projects','EVM Charge','I coauthored this EVM charge draft with Conner Swenberg and Kyle Scott. It covers one-time ERC-20 payments through HTTP payment authentication using the MPP protocol.',[link('Read the draft','https://paymentauth.org/draft-evm-charge-00.pdf'),link('Source code','https://github.com/tempoxyz/mpp-specs/blob/main/specs/methods/evm/draft-evm-charge-00.md')],['payments','HTTP','ERC-20','technical writing','standard','coauthor'],'26 September 2026'),
  entry('megaeth-career','career','MegaETH','I led growth, ran the social accounts, and wrote the content for about a year before moving into an ecosystem role at mainnet launch.',[link('MegaETH','https://www.megaeth.com/'),link('Selected writing','https://x.com/bread_','wrote the content')],['ecosystem','leadership','marketing','social','crypto','blockchain','MegaLabs'],'Nov 2024–present',{role:'Head of Ecosystem, previously Growth',organization:'megaeth'}),
  entry('builder-career','career','Independent product work','I build products, write content and do advisory work. Early days included an NFT marketplace, launchpad, and modular smart contracts as contract work, which later gave way to educational content and smaller app experiments.',[link('Selected projects','/explore/?q=Projects','build products')],['product','builder','advisor','startup','self-employed','NFT','marketplace'],'Mar 2021–present',{role:'Product builder & advisor'}),
  entry('helseplattformen-career','career','Helseplattformen','I led the Epic integration architecture for a rollout in Norway. That covered radiology and emergency workflows, international staff training, and system testing.',[link('Helseplattformen','https://www.helseplattformen.no/')],['healthcare','Epic','Bridges','integration','implementation','consulting','international','Norway','outside crypto'],'Sep 2019–Nov 2023',{role:'Epic Integration Consultant',organization:'helseplattformen'}),
  entry('uic-career','career','University of Illinois Chicago','I led the Epic Bridges and Cloverleaf integration work for the conversion initiative. I also advised the real-time interface team on strategy, troubleshooting, and best practices.',[link('University of Illinois Chicago','https://www.uic.edu/')],['healthcare','Epic','Bridges','Cloverleaf','conversion','integration','implementation','consulting','UIC','outside crypto'],'Feb 2019–Sep 2019',{role:'Epic Integration Consultant',organization:'uic'}),
  entry('ardent-career','career','Ardent Health','I led Epic Bridges and Cloverleaf interface work across clinical systems, from conversions and testing to implementation and upgrades.',[link('Ardent Health','https://ardenthealth.com/')],['healthcare','Epic','Bridges','Cloverleaf','conversion','integration','implementation','consulting','Ardent Health Services','outside crypto'],'Jan 2017–Feb 2019',{role:'Epic Integration Consultant',organization:'ardent'}),
  entry('jefferson-career','career','Thomas Jefferson University','I led the build, testing, and implementation of integrations across clinical and administrative Epic modules, including Cloverleaf vendor interfaces.',[link('Thomas Jefferson University','https://www.jefferson.edu/')],['healthcare','Epic','Bridges','Cloverleaf','integration','implementation','consulting','Jefferson','outside crypto'],'Nov 2015–Dec 2016',{role:'Epic Integration Consultant',organization:'jefferson'}),
  entry('mercy-career','career','Mercy','I started as an Associate Application Developer and moved up to Senior Application Developer. My work included Epic and vendor integrations, upgrades, and helping implement an EHR service offering.',[link('Mercy','https://www.mercy.net/')],['healthcare','Epic','Bridges','HL7','TIBCO','Corepoint','integration','implementation','application development','outside crypto'],'May 2011–Nov 2015',{role:'Application development',organization:'mercy'}),
  entry('node-specialization','writing','MegaETH Node Specialization','Pre-employment content around MegaETH, helping showcase their node specialization.',[link('Read the post','https://x.com/bread_/status/1853524033813565576')],['technical','blockchain','nodes','architecture']),
  entry('x402','writing','Explaining x402','My visual explanation of why x402 is useful/powerful.',[link('Read the post','https://x.com/bread_/status/2026375231762477126')],['technical','payments','HTTP','x402']),
  entry('based-rollups','writing','Based rollups','Articulating the nuance of based rollups and how they differed from the known constructions.',[link('Read the post','https://x.com/bread_/status/1838546025415610865')],['technical','Ethereum','rollup']),
  entry('data-availability','writing','Data Availability','Explaining Data Availability during the blob wars of Ethereum.',[link('Read the post','https://x.com/bread_/status/1841107392760857035')],['technical','blockchain','data']),
  entry('finality','writing','Finality','Trying to articulate what Finality even is, and how it behaves for L2s.',[link('Read the post','https://x.com/bread_/status/1844293733472432176')],['technical','blockchain']),
  entry('10ms','writing','10ms blocks','A technical write-up of what MegaETH "mini-blocks" were and how they compared to the landscape of fast chains.',[link('Read the post','https://x.com/megaeth/status/1897709751523316000')],['technical','latency','performance','MegaETH']),
  entry('blockspace','writing','We don’t have enough quality blockspace','My take on the quality of blockspace.',[link('Read the post','https://x.com/bread_/status/2019077035709333594')],['blockchain','opinion','technical']),
  entry('oracles','writing','Real-time oracles','My explanation of the Native Oracle being co-built between Chainlink and MegaETH, and how it was different from push and pull variants.',[link('Read the post','https://x.com/bread_/status/1978880262512746642')],['technical','data','oracles']),
  entry('openclaw','writing','Demystifying OpenClaw','Trying to explain to others how OpenClaw worked and why it was powerful.',[link('Read the post','https://x.com/bread_/status/2018012180147556849')],['AI','agents','technical','tools']),
  entry('testnet','writing','Public testnet','My writing for MegaETH and the launch of its public testnet.',[link('Read the post','https://x.com/megaeth/status/1903099481874153880')],['launch','marketing','developer','MegaETH']),
  entry('web2','writing','MegaETH vs Web2','More technical writing for MegaETH to showcase what "real-time" meant relative to Web2.',[link('Read the post','https://x.com/megaeth/status/1882515829289615642')],['technical','performance','comparison']),
  entry('public-sale','writing','Public sale','My post around MegaETH’s public sale to help convey the process.',[link('Read the post','https://x.com/bread_/status/1982503679891808675')],['launch','marketing','MegaETH']),
  entry('explorer','writing','Explorer UX','Lighthearted technical post to convey a complex topic and impress.',[link('Read the post','https://x.com/bread_/status/1908384124269977771')],['design','user experience','blockchain']),
  entry('modern-market','conversations','Modern Market','I’m a host and contributor to Modern Market, a morning show for internet entrepreneurs.',[link('Visit Modern Market','https://x.com/modernmarket_')],['media','appearance','interview','podcast','entrepreneur','host','show']),
  entry('empire','conversations','Empire / Blockworks','I was a guest on Blockworks’ Empire podcast with Lei Yang. We talked about MegaETH, L2s, and building an ecosystem.',[link('Watch the conversation','https://blockworks.com/podcast/empire/886fa6cc-0b23-11f1-bb1a-9733ca64f26f')],['media','appearance','guest','interview','podcast','ecosystem','L2'],'16 February 2026'),
  // Public destinations already published in the landing footer.
  entry('contact-email','contact','Email','hello@bread.build',[link('hello@bread.build','mailto:hello@bread.build')],['contact','email','e-mail','address','reach out','get in touch','message']),
  entry('contact-x','contact','X','@bread_',[link('@bread_','https://x.com/bread_')],['contact','social','Twitter','X','follow','connect','profile']),
  entry('contact-github','contact','GitHub','0xBreadguy',[link('0xBreadguy','https://github.com/0xBreadguy')],['contact','social','GitHub','repositories','code','profile','connect']),
  entry('contact-telegram','contact','Telegram','@Oxbreadguy',[link('@Oxbreadguy','https://t.me/Oxbreadguy')],['contact','social','Telegram','message','chat','DM','reach out','connect']),
  // The graph replaces this description in Explore. Views without the graph
  // (script-free catalog, agent exports, search judging) still read it.
  entry('github-activity','now','My last six months of GitHub',`${GITHUB_ACTIVITY.total} contributions since ${githubSince}.`,[link('0xBreadguy on GitHub','https://github.com/0xBreadguy')],['GitHub','commits','contributions','code','open source','activity','shipping']),
  ...PROFILE_FACTS,
]);
export const FACT_BY_ID=new Map(FACTS.map(fact=>[fact.id,fact]));
