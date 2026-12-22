"""anchos.py <carpeta> [...]: abre cada web del buzón (o dist si se pasa --dist) en 22 tamaños y dice qué botón, enlace, campo o título se sale de la pantalla.
Lánzalo por turnos: python tools/turno.py --min 4 -- python tools/anchos.py mi-web"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
T = Path(__file__).resolve().parent.parent; B = T.parent.parent
TAM = ((320,568),(360,640),(375,667),(390,844),(430,932),(560,900),(600,390),(640,360),(667,375),(740,360),(844,390),(915,412),(932,430),(768,1024),(820,1180),(959,700),(960,600),(1024,768),(1100,700),(1280,720),(1366,768),(1920,1080))
JS = """()=>{const o=[],W=document.documentElement.clientWidth;
const desl=e=>{for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);if(/auto|scroll/.test(s.overflowX)&&p.scrollWidth>p.clientWidth+1)return true;if(s.position==='fixed'&&(s.visibility==='hidden'||s.opacity==='0'))return true;if(p.getAttribute('aria-hidden')==='true')return true}return false};
document.querySelectorAll('button,a[href],input,select,textarea,h1,h2,h3,output,td').forEach(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);if(r.width<3||r.height<3||s.visibility==='hidden'||s.opacity==='0'||e.getAttribute('aria-hidden')==='true')return;if(r.right<0||(r.left<=0&&r.right>=W))return;if((r.right>W+2||r.left<-2)&&!desl(e))o.push(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+' «'+(e.getAttribute('aria-label')||e.textContent).trim().replace(/\\s+/g,' ').slice(0,28)+'» '+Math.round(r.left)+'→'+Math.round(r.right)+' de '+W)});
return [document.documentElement.scrollWidth-W,o]}"""
def main():
    a = [x for x in sys.argv[1:] if x != '--dist']; dist = '--dist' in sys.argv; mal = 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome')
        for s in a:
            f = (T/'webs'/s/'dist' if dist else B/s)/'index.html'
            if not f.exists(): print('??', s, 'no existe', f); continue
            c = b.new_context(locale='es-ES', timezone_id='Europe/Madrid', reduced_motion='reduce'); g = c.new_page(); g.goto(f.as_uri()); g.wait_for_timeout(900); fallos = []
            for w, h in TAM:
                g.set_viewport_size({'width': w, 'height': h}); g.wait_for_timeout(260); d, o = g.evaluate(JS)
                if d > 1: fallos.append(f'{w}×{h}: la página se ensancha {d} px')
                fallos += [f'{w}×{h}: {x}' for x in o[:4]]
            c.close(); mal += bool(fallos); print(('MAL ' if fallos else 'OK  ') + s)
            for x in fallos[:14]: print('      ' + x)
        b.close()
    print(len(a), 'webs,', mal, 'con algo fuera de la pantalla')
if __name__ == '__main__': main()
