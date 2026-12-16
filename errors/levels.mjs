// Generate a reproducible set of boards at build time. The browser picks a new one per round.
export function levels(code, count = 128) {
    let seed = code;
    function random(n) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor(seed / 2 ** 32 * n);
    }
    const n = {404:7,410:5,483:6}[code];
    const directions = [-1,1,-n,n];
    function step(p,d) {
        const q = p+d;
        if (q<0 || q>=n*n || (Math.abs(d)===1 && Math.floor(p/n)!==Math.floor(q/n))) return p;
        return q;
    }
    function carve(cells) {
        // Depth-first traversal. Leave unused cells as obstacles in the one-stroke puzzle.
        const path = [0];
        const target = 17 + random(5);
        cells[0]='.';
        while (path.length) {
            const p = path.at(-1);
            const options = directions.filter(d=>{
                const mid = step(p,d);
                if (mid===p || cells[mid]!== '#') return false;
                return code===410 || (step(mid,d)!==mid && cells[step(mid,d)]==='#');
            });
            if (!options.length) {
                if (code===410) return false;
                path.pop();
                continue;
            }
            const d = options[random(options.length)];
            const mid = step(p,d);
            cells[mid]='.';
            const q = code===410 ? mid : step(mid,d);
            cells[q]='.';
            path.push(q);
            if (code===410 && path.length===target) {
                cells[q]='G';
                return true;
            }
        }
        return true;
    }
    function chooseExit(cells) {
        // On ice, only stopping positions are reachable states.
        const queue=[0], distance=new Map([[0,0]]);
        for (const p of queue) {
            for (const d of directions) {
                let q=p;
                do {
                    const next=step(q,d);
                    if (next===q || cells[next]==='#') break;
                    q=next;
                } while (code===483);
                if (distance.has(q)) continue;
                distance.set(q,distance.get(p)+1);
                queue.push(q);
            }
        }
        const goal=queue.at(-1);
        if (distance.get(goal)<(code===483?5:14)) return false;
        cells[goal]='G';
        return true;
    }
    const boards = new Set();
    for (let tries=0; boards.size<count && tries<10000; tries++) {
        const cells=Array(n*n).fill('#');
        if (code===483) {
            for (let i=1;i<cells.length;i++) if (random(4)!==0) cells[i]='.';
            cells[0]='.';
        } else if (!carve(cells)) continue;
        if (code!==410 && !chooseExit(cells)) continue;
        boards.add(cells.join(''));
    }
    if (boards.size!==count) throw Error('Not enough levels for '+code);
    return [...boards];
}
