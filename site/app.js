import {startFieldBackground} from './field-background.mjs';
import {createCharacterArtwork} from './character-artwork.mjs';
import {startCharacterIdle} from './character-idle.mjs';
import {startCharacterStill} from './character-still.mjs';
import {createCharacterArrival} from './character-arrival.mjs';
import {startPortfolioExplorer} from './explore/explore.mjs';
const artwork=createCharacterArtwork({animated:true,sourceURL:new URL('./assets/character/landing/portrait.webp',import.meta.url).href});
const arrival=createCharacterArrival();
const field=startFieldBackground({artwork,load:arrival.load,defer:/^\/explore\/?$/.test(location.pathname)});
// Toggle between the original ASCII ramp and BREAD lettering.
const wordStudy=document.getElementById('word-study');
let originalAscii=true;
field.setWordVariant(1);
wordStudy?.addEventListener('click',()=>{
  originalAscii=!originalAscii;
  field.setWordVariant(originalAscii?1:0);
  wordStudy.setAttribute('aria-pressed',String(originalAscii));
  wordStudy.setAttribute('aria-label',originalAscii?'Switch to BREAD lettering':'Switch to original ASCII');
});
const idle=startCharacterIdle({artwork,controller:field});
startCharacterStill({artwork,controller:field});
startPortfolioExplorer({controller:field,idle});

// Labels remain available to pointer and keyboard users, and Escape dismisses
// them until the next control is approached or focused.
for(const group of document.querySelectorAll('.footer-socials,.theme-toggle,.word-study')){
  window.addEventListener('keydown',event=>{if(event.key==='Escape')group.dataset.labelsDismissed='true';});
  group.addEventListener('focusin',()=>{delete group.dataset.labelsDismissed;});
  group.addEventListener('pointerover',event=>{
    if(event.target.closest('a,button')!==event.relatedTarget?.closest?.('a,button'))delete group.dataset.labelsDismissed;
  });
}
