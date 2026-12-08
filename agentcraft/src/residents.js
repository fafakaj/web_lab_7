import {bake,box,group} from './village-art.js';

const residents = [
    {trade:'gardener',coat:'olive',skin:'tan',speed:.79,route:[[53.8,84.6],[54.1,85.8],[54.2,81],[51.1,79.7],[51.3,77.1],[50.6,74],[50.5,70.7],[48.5,70.6],[49.1,76.8],[49.7,79.4],[53.8,80.8]]},
    {trade:'baker',coat:'wine',skin:'skin',speed:.87,route:[[57.3,82],[59.7,82.8],[61.3,80.8],[60,78.4],[57.5,78.2],[56.6,80.3]]},
    {trade:'archivist',coat:'dusk',skin:'skin',speed:.72,route:[[57.8,73.9],[58.3,71.5],[58,69.6],[55.2,70],[52.7,70.4],[52.8,76.5],[55.3,77],[57.6,76.1]]}
];

function model(scene,{trade,coat,skin}) {
    const root=group(scene),body=group(root),head=group(root,0,1.51,0);
    root.name='villager';
    root.userData.trade=trade;
    box(body,coat,0,.98,0,.60,.83,.43);
    box(body,trade==='archivist'?'teal':'apron',0,.86,.224,.44,.49,.032);
    box(body,'brow',0,.89,0,.611,.075,.446);
    box(body,'gold',.05,.89,.24,.093,.069,.04);
    box(body,trade==='baker'?'cream':'teal',0,1.34,.04,.57,.105,.44);
    // Folded sleeves meet in front of the tunic.
    for(const side of [-1,1]){
        box(body,coat,side*.286,1.13,.09,.18,.37,.22).rotation.x=-.30;
        box(body,coat,side*.16,1.06,.245,.31,.17,.19);
    }
    box(body,skin,.035,1.075,.26,.18,.145,.197);
    box(head,skin,0,.015,0,.51,.51,.49);
    for(const side of [-1,1]){
        box(head,'white',side*.14,.065,.253,.14,.065,.03);
        box(head,'moss',side*.112,.065,.274,.052,.065,.023);
        if(trade==='archivist'){
            for(const dy of [-.045,.045])box(head,'gold',side*.14,.065+dy,.286,.175,.023,.02);
            for(const dx of [-.083,.083])box(head,'gold',side*.14+dx,.065,.286,.021,.10,.02);
        }
    }
    box(head,'brow',0,.136,.253,.41,.057,.047);
    box(head,skin,0,-.045,.295,.13,.217,.151);
    if(trade==='gardener'){
        box(head,'honey',0,.251,0,.70,.079,.66);
        box(head,'honey',0,.343,0,.48,.145,.46);
        box(head,'wine',0,.295,0,.49,.049,.47);
    }else if(trade==='baker'){
        box(head,'cream',0,.252,0,.54,.11,.5);
        box(head,'white',-.045,.35,-.014,.57,.15,.54);
    }else{
        box(head,'dusk',0,.258,-.014,.55,.124,.52);
        box(head,'teal',0,.232,.207,.56,.052,.24);
    }
    bake(body);bake(head);
    const legs=[-1,1].map(side=>{
        const leg=group(root,side*.142,.63,0);
        box(leg,coat,0,-.20,0,.249,.42,.31);
        box(leg,'boots',0,-.48,.027,.257,.27,.374);
        bake(leg);return leg;
    });
    return {root,head,legs};
}

export function createResidents(scene,walkHeight){
    const walkers=residents.map((spec,i)=>{
        const actor=model(scene,spec),[x,z]=spec.route[0];
        actor.root.position.set(x,walkHeight(x,z,16)??16,z);
        const [tx,tz]=spec.route[1];
        actor.root.rotation.y=Math.atan2(tx-x,tz-z);
        return {...actor,...spec,target:1,direction:1,rest:0,phase:i*2};
    });
    return function update(dt){
        for(const actor of walkers){
            const {root,head,legs,route}=actor,p=root.position;
            const [tx,tz]=route[actor.target],dx=tx-p.x,dz=tz-p.z,d=Math.hypot(dx,dz);
            let gait=0;
            if(actor.rest>0){
                actor.rest-=dt;
                head.rotation.y=.16*Math.sin(actor.rest*2);
            }else if(d<.055){
                actor.rest=.6+(actor.target%3)*.52;
                actor.target=(actor.target+actor.direction+route.length)%route.length;
            }else{
                const stride=Math.min(d,dt*actor.speed),x=p.x+dx/d*stride,z=p.z+dz/d*stride;
                const y=walkHeight(x,z,p.y);
                if(y===null){
                    actor.direction*=-1;
                    actor.target=(actor.target+actor.direction+route.length)%route.length;
                    actor.rest=.9;
                }else{
                    const turn=Math.atan2(dx,dz)-root.rotation.y;
                    root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*6);
                    actor.phase+=stride*8.3;
                    gait=Math.sin(actor.phase);
                    p.set(x,y+.025*Math.abs(gait),z);
                    head.rotation.y=.045*gait;
                }
            }
            legs[0].rotation.x=.48*gait;
            legs[1].rotation.x=-.48*gait;
        }
    };
}
