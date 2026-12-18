/* Numeric precision and scrub controls share the same inputs. */
'use strict';
window.ForwardRange={
  attach(id,limits,onInput,onChange){
    const number=document.getElementById(id);
    const slider=document.createElement('input');
    slider.type='range';slider.id=id+'Slider';slider.className='fw-param-slider';
    const label=number.closest('label');
    slider.setAttribute('aria-label',(label?.textContent.trim()||number.getAttribute('aria-label')||id)+' 滑块');
    number.after(slider);
    function sync(){
      const value=Number(number.value),[lo,hi,step]=limits(value);
      slider.min=Math.min(lo,Number.isFinite(value)?value:lo);
      slider.max=Math.max(hi,Number.isFinite(value)?value:hi);
      slider.step=step||'any';
      slider.value=Number.isFinite(value)?value:(lo+hi)/2;
      slider.disabled=number.disabled;
      slider.setAttribute('aria-valuetext',number.value);
    }
    function send(kind){
      number.value=slider.value;
      slider.dataset.scrubbing='true';
      number.dispatchEvent(new Event(kind,{bubbles:true}));
      delete slider.dataset.scrubbing;
    }
    slider.addEventListener('input',()=>send('input'));
    slider.addEventListener('change',()=>send('change'));
    slider.addEventListener('wheel',e=>{
      if(!e.altKey||slider.disabled)return;
      e.preventDefault();
      const step=Number(slider.step)||((Number(slider.max)-Number(slider.min))/150);
      slider.value=Number(slider.value)+Math.sign(-e.deltaY)*step;
      send('input');
      clearTimeout(slider._finish);
      slider._finish=setTimeout(()=>send('change'),160);
    },{passive:false});
    number.addEventListener('input',()=>{sync();onInput?.();});
    number.addEventListener('change',()=>{sync();onChange?.();});
    return {sync};
  }
};
