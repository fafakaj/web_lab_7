import * as T from 'three';

const paths={
    visitor:[[58,34,105],[57,29,99],[55.5,24,95.7]],
    admin:[[58,34,105],[61,29,98],[62.5,27.8,94],[62.4,24.8,90.6]],
};
export function arrivalPath(admin,landing){
    const points=paths[admin?'admin':'visitor'].map(v=>new T.Vector3(...v));
    return new T.CatmullRomCurve3([...points,landing.clone()],false,'centripetal');
}
export function createArrival(camera,finish){
    const motion=matchMedia('(prefers-reduced-motion: reduce)'),seen=new Set();
    const skip=document.createElement('button');
    skip.id='skipArrival';skip.type='button';skip.textContent='Пропустить';skip.hidden=true;
    skip.setAttribute('aria-label','Пропустить вступительный пролёт');
    document.body.append(skip);
    let track=null,startTime=0;
    const landing=new T.Vector3(),facing=new T.Quaternion(),look=new T.Vector3(54.6,20.5,78.9);
    function stop(restoreFocus=true){
        if(!track)return;
        track=null;skip.hidden=true;
        camera.position.copy(landing);camera.quaternion.copy(facing);finish(restoreFocus);
    }
    function update(now){
        if(!track)return;
        const t=T.MathUtils.clamp((now-startTime)/3400,0,1);
        if(t===1){stop();return;}
        track.getPointAt(t*t*(3-2*t),camera.position);
        camera.lookAt(look);camera.quaternion.slerp(facing,T.MathUtils.smoothstep(t,.48,1));
    }
    skip.onclick=()=>stop();
    document.addEventListener('keydown',e=>{
        if(track&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop();}
    },true);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(false);});
    motion.addEventListener('change',()=>{if(motion.matches)stop();});
    function start(admin,restored){
        const key='agentcraft.arrival.v1.'+(admin?'admin':'visitor');
        let visited=seen.has(key);
        try{visited=visited||sessionStorage.getItem(key)==='1';}catch{}
        if(visited||restored||document.hidden||motion.matches)return false;
        seen.add(key);try{sessionStorage.setItem(key,'1');}catch{}
        landing.copy(camera.position);facing.copy(camera.quaternion);
        track=arrivalPath(admin,landing);startTime=performance.now();update(startTime);
        skip.hidden=false;skip.focus({preventScroll:true});return true;
    }
    return {start,update,stop,get active(){return track!==null;}};
}
