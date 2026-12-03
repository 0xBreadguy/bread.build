// Compact marks from the organizations' own published assets. See assets/organizations/README.md.
export const ORGANIZATION_MARKS=Object.freeze({
  megaeth:{file:'megaeth.svg',vector:true},
  helseplattformen:{file:'helseplattformen.svg',vector:true},
  uic:{file:'uic.png'},
  ardent:{file:'ardent.png',small:true},
  jefferson:{file:'jefferson.svg',vector:true},
  mercy:{file:'mercy.png'},
});

export function decorateWorkHistory({doc,item,heading,body,fact}){
  if(fact.category!=='career')return;
  item.classList.add('explore-entry-career');
  const slot=doc.createElement('span');slot.className='explore-organization-mark';slot.setAttribute('aria-hidden','true');
  const mark=Object.hasOwn(ORGANIZATION_MARKS,fact.organization)?ORGANIZATION_MARKS[fact.organization]:null;
  if(mark){
    if(mark.vector){slot.classList.add('explore-organization-vector',`explore-organization-${fact.organization}`);}
    else{
      const image=doc.createElement('img');image.src=`/assets/organizations/${mark.file}`;image.alt='';image.width=image.height=mark.small?16:22;image.decoding='async';slot.append(image);
    }
  }
  heading.prepend(slot);
  if(fact.role){
    const metadata=doc.createElement('p');metadata.className='explore-entry-role';
    const role=doc.createElement('span');role.textContent=fact.role;metadata.append(role);
    if(fact.date){const date=doc.createElement('span');date.className='explore-role-date';date.textContent=fact.date;metadata.append(date);}
    body.append(metadata);
  }
}
