import {useEffect} from 'react';

// Measure the filters above the sheets so wrapped toolbars and modal headers
// leave the same usable spreadsheet area on every screen size.
export default function useReportSheetHeight(activeReport){
  useEffect(()=>{
    let frame;
    const update=()=>{
      const groups=new Map();
      document.querySelectorAll('.channel-sheet,.variance-sheet').forEach(sheet=>{
        const root=sheet.closest('[role="dialog"]')||sheet.closest('main');
        if(!root)return;
        if(!groups.has(root))groups.set(root,[]);
        groups.get(root).push(sheet);
      });
      for(const [root,sheets] of groups){
        const inDialog=root.getAttribute('role')==='dialog';
        let top=sheets[0].getBoundingClientRect().top+window.scrollY;
        if(inDialog){
          // Layout offsets stay stable while the modal translates into view.
          top=0;
          for(let node=sheets[0];node;node=node.offsetParent)top+=node.offsetTop;
        }
        const bottom=window.visualViewport?.height||window.innerHeight;
        const height=Math.max(120,Math.floor(bottom-top-16));
        for(const sheet of sheets){
          const value=`${height}px`;
          if(sheet.style.getPropertyValue('--report-sheet-height')!==value)sheet.style.setProperty('--report-sheet-height',value);
          sheet.dataset.viewportFill='true';
        }
      }
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    const resize=new ResizeObserver(schedule);
    const main=document.querySelector('.main-content');
    const header=document.querySelector('.app-header');
    if(main)resize.observe(main);
    if(header)resize.observe(header);
    const mutation=new MutationObserver(schedule);
    mutation.observe(document.body,{childList:true,subtree:true});
    window.addEventListener('resize',schedule);
    document.addEventListener('transitionend',schedule,true);
    document.addEventListener('animationend',schedule,true);
    window.visualViewport?.addEventListener('resize',schedule);
    schedule();
    return()=>{cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();window.removeEventListener('resize',schedule);document.removeEventListener('transitionend',schedule,true);document.removeEventListener('animationend',schedule,true);window.visualViewport?.removeEventListener('resize',schedule);};
  },[activeReport]);
}
