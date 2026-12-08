import {residentModel} from './skins.js';

const residents = [
    {trade:'gardener',name:'Ярослав',speed:.79,route:[[53.8,84.6],[54.1,85.8],[54.2,81],[51.1,79.7],[51.3,77.1],[50.6,74],[50.5,70.7],[48.5,70.6],[49.1,76.8],[49.7,79.4],[53.8,80.8]]},
    {trade:'baker',name:'Евгений',speed:.87,route:[[57.3,82],[59.7,82.8],[61.3,80.8],[60,78.4],[57.5,78.2],[56.6,80.3]]},
    {trade:'archivist',name:'Игорь',speed:.72,route:[[57.8,73.9],[58.3,71.5],[58,69.6],[55.2,70],[52.7,70.4],[52.8,76.5],[55.3,77],[57.6,76.1]]}
];

export function createResidents(scene,walkHeight){
    const walkers=residents.map((spec,i)=>{
        const actor=residentModel(scene,spec),[x,z]=spec.route[0];
        actor.root.position.set(x,walkHeight(x,z,16)??16,z);
        const [tx,tz]=spec.route[1];
        actor.root.rotation.y=Math.atan2(tx-x,tz-z);
        return {...actor,...spec,target:1,direction:1,rest:0,phase:i*2};
    });
    return function update(dt,camera){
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
            actor.label.visible=p.distanceToSquared(camera.position)<27*27;
            actor.label.position.set(p.x,p.y+(actor.trade==='gardener'?2.40:2.17),p.z);
            actor.label.quaternion.copy(camera.quaternion);
            legs[0].rotation.x=.48*gait;
            legs[1].rotation.x=-.48*gait;
        }
    };
}
