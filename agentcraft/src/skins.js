import * as T from 'three';
import {bake,box,group} from './village-art.js';
import {packMaterial} from './makeup.js';

function yaroslav(body,head){
    // Layered blond fringe, pointed ears and a bow visible from behind.
    box(body,'ivory',0,.91,0,.53,.73,.36);
    box(body,'charcoal',0,.64,0,.57,.19,.41);
    box(body,'caramel',0,1.35,-.18,.66,.65,.22);
    box(body,'ink',0,1.24,.15,.44,.10,.12);
    box(head,'ivory',0,0,0,.59,.56,.47);
    box(head,'blond',0,.23,-.015,.65,.21,.53);
    box(head,'caramel',0,-.013,-.225,.64,.59,.15);
    for(const side of [-1,1]){
        box(head,'blond',side*.285,-.04,-.04,.12,.52,.45);
        box(head,'blond',side*.215,.41,-.09,.205,.28,.16).rotation.z=-side*.22;
        box(head,'blond',side*.26,.58,-.09,.105,.15,.14);
        box(head,'blush',side*.22,.43,.005,.105,.18,.04).rotation.z=-side*.22;
        box(head,'ink',side*.12,.32,-.24,.21,.12,.12).rotation.z=side*.19;
        box(head,'ink',side*.145,.047,.245,.17,.06,.027);
        box(head,'iris',side*.14,-.024,.247,.131,.115,.033);
        box(head,'gold',side*.14,-.074,.267,.12,.035,.023);
        box(head,'ivory',side*.163,.004,.268,.035,.035,.021);
        box(head,'blush',side*.218,-.122,.245,.10,.054,.03);
        box(body,'snow',side*.277,1.02,.08,.17,.35,.21).rotation.x=-.30;
    }
    box(head,'ink',0,.315,-.04,.38,.061,.14);
    for(const side of [-1,1])box(head,'ink',side*.083,.351,-.025,.13,.073,.10).rotation.z=side*.19;
    box(head,'blond',-.095,.165,.247,.31,.16,.09).rotation.z=.15;
    box(head,'blond',.12,.176,.244,.16,.18,.084).rotation.z=.35;
    box(head,'caramel',.01,-.14,.246,.08,.021,.022);
    const jar=group(body,.18,.90,.245,-.12);
    box(jar,'rose',0,.007,0,.28,.27,.25);
    box(jar,'wine',0,.16,0,.32,.067,.28);
    box(jar,'ivory',0,.205,-.015,.10,.061,.10);
    box(jar,'coral',.075,.202,.04,.074,.05,.074);
    box(body,'ivory',.30,.9,.28,.12,.12,.14);
}
function evgeny(body,head){
    box(body,'plush',0,.88,0,.68,.67,.49);
    box(body,'plush',0,.89,0,.75,.49,.43);
    box(body,'blush',0,.84,.244,.49,.44,.055);
    box(head,'plush',0,0,0,.65,.54,.51);
    box(head,'plush',0,-.013,.018,.72,.36,.48);
    box(head,'blush',0,.26,-.005,.52,.08,.44);
    for(const side of [-1,1]){
        box(head,'plush',side*.273,.28,-.04,.202,.19,.19).rotation.z=side*.37;
        box(head,'rose',side*.275,.29,.063,.116,.099,.042).rotation.z=side*.37;
        box(head,'ink',side*.154,.044,.268,.055,.062,.025);
        box(head,'coral',side*.251,-.079,.262,.111,.065,.028);
        const ring=group(head,side*.156,.036,.298);
        for(let i=0;i<8;i++){
            const angle=i*Math.PI/4;
            box(ring,'brow',.107*Math.sin(angle),.106*Math.cos(angle),0,.097,.015,.020).rotation.z=-angle;
        }
        box(head,'brow',side*.29,.057,.18,.017,.021,.245);
        box(body,'plush',side*.342,.96,.15,.18,.30,.23).rotation.x=-.43;
    }
    box(head,'brow',0,.055,.296,.092,.019,.018);
    box(head,'coral',0,-.068,.294,.206,.135,.13);
    for(const side of [-1,1])box(head,'rose',side*.052,-.066,.365,.035,.049,.015);
    // Open laptop. The outside of the lid faces the other villagers.
    box(body,'silver',0,.825,.345,.57,.045,.36);
    const lid=group(body,0,.825,.505);lid.rotation.x=.18;
    box(lid,'charcoal',0,.163,0,.58,.326,.032);
    for(const [x,y,c] of [[-.16,.21,'pink'],[.17,.23,'gold'],[.06,.105,'teal']]){
        box(lid,c,x,y,.022,.054,.076,.011);
        box(lid,c,x,y,.023,.079,.047,.013);
    }
    box(lid,'silver',0,.164,-.021,.52,.266,.012);
}
function igor(body,head){
    box(body,'ink',0,.95,0,.48,.67,.36);
    box(body,'snow',0,.95,.014,.435,.62,.357);
    box(body,'ink',0,1.33,0,.205,.15,.19);
    for(const side of [-1,1]){
        box(body,'ink',side*.255,.945,0,.139,.50,.22).rotation.z=side*.10;
        box(body,'snow',side*.255,.948,.012,.104,.455,.219).rotation.z=side*.10;
        box(head,'ink',side*.341,-.056,0,.172,.177,.16);
        box(head,'snow',side*.344,-.055,.019,.125,.129,.15);
        box(head,'ink',side*.358,-.054,.10,.045,.026,.016);
    }
    // Draw the outline behind a single uninterrupted white face on both sides.
    const rows=[[-.30,-.24,.39],[-.24,-.17,.53],[-.17,-.08,.61],[-.08,.15,.65],
                [.15,.23,.62],[.23,.29,.55],[.29,.34,.43],[.34,.365,.27]];
    for(const [bottom,top,width] of rows){
        const y=(bottom+top)/2;
        box(head,'ink',0,y,0,width,top-bottom,.486);
        const lo=bottom===-.30?bottom+.022:bottom,hi=top===.365?top-.022:top;
        box(head,'snow',0,(lo+hi)/2,0,width-.043,hi-lo,.508);
    }
    for(const side of [-1,1])box(head,'snow',side*.326,.032,0,.012,.188,.44);
    for(const side of [-1,1])box(head,'ink',side*.157,-.011,.262,.061,.071,.021);
    box(head,'ink',-.005,-.069,.262,.025,.10,.022).rotation.z=-.16;
    box(head,'ink',.016,-.17,.264,.092,.023,.026).rotation.z=-.07;
}
const characters={
    gardener:{draw:yaroslav,pants:'charcoal',shoes:'boots'},
    baker:{draw:evgeny,pants:'plush',shoes:'rose'},
    archivist:{draw:igor,pants:'snow',shoes:'ink'}
};
function nameplate(scene,name){
    const c=document.createElement('canvas');c.width=192;c.height=48;
    const g=c.getContext('2d');g.fillStyle='#342c39';g.fillRect(0,0,192,48);
    g.font='24px Pixel, monospace';g.textAlign='center';g.textBaseline='middle';
    g.fillStyle='#ffedcd';g.fillText(name,96,24);
    const texture=new T.CanvasTexture(c);texture.magFilter=T.NearestFilter;
    const mat=packMaterial('gbuffers_entities',texture);mat.uniforms.acBlockLight.value=.84;
    const label=new T.Mesh(new T.PlaneGeometry(1.05,.26),mat);
    label.layers.set(2); // Render the name above its owner without casting a rectangular shadow.
    scene.add(label);return label;
}
export function residentModel(scene,{trade,name}){
    const style=characters[trade],root=group(scene),body=group(root),head=group(root,0,1.53,0);
    root.name='villager';root.userData.trade=trade;root.userData.displayName=name;
    style.draw(body,head);bake(body);bake(head);
    const legs=[-1,1].map(side=>{
        const leg=group(root,side*.14,.64,0);
        box(leg,style.pants,0,-.215,0,.229,.44,.28);
        box(leg,style.shoes,0,-.523,.025,.239,.21,.31);
        bake(leg);return leg;
    });
    return {root,head,legs,label:nameplate(scene,name)};
}
