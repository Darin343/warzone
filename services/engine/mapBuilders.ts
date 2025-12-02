
import { GridCell, Position, GameMap } from "../../types";

export const createEmptyMap = (width: number, height: number, fillWall: boolean = false): GridCell[][] => {
    const grid: GridCell[][] = [];
    for (let y = 0; y < height; y++) {
        const row: GridCell[] = [];
        for (let x = 0; x < width; x++) {
            row.push({ x, y, isWall: fillWall, isWindow: false, isCover: false, isBroken: false, isCrater: false, cost: 1, isVoid: false, isRoad: false });
        }
        grid.push(row);
    }
    for(let y=0; y<height; y++) { grid[y][0].isWall = true; grid[y][width-1].isWall = true; }
    for(let x=0; x<width; x++) { grid[0][x].isWall = true; grid[height-1][x].isWall = true; }
    return grid;
};

export const drawRect = (grid: GridCell[][], width: number, height: number, x: number, y: number, w: number, h: number, type: 'wall' | 'cover' | 'clear') => {
    for(let iy=y; iy<y+h; iy++) {
        for(let ix=x; ix<x+w; ix++) {
            if(iy > 0 && iy < height-1 && ix > 0 && ix < width-1) {
                if (type === 'wall') { grid[iy][ix].isWall = true; grid[iy][ix].isWindow = false; }
                if (type === 'cover') { grid[iy][ix].isCover = true; grid[iy][ix].isWall = false; }
                if (type === 'clear') { 
                    grid[iy][ix].isWall = false; 
                    grid[iy][ix].isWindow = false; 
                    grid[iy][ix].isCover = false; 
                    grid[iy][ix].isVoid = false;
                }
            }
        }
    }
};

export const createBuilding = (grid: GridCell[][], width: number, height: number, x: number, y: number, w: number, h: number) => {
    drawRect(grid, width, height, x, y, w, h, 'wall');
    drawRect(grid, width, height, x+1, y+1, w-2, h-2, 'clear');
    
    const doorSides = [{x: x + Math.floor(w/2), y: y}, {x: x + Math.floor(w/2), y: y + h - 1}, {x: x, y: y + Math.floor(h/2)}, {x: x + w - 1, y: y + Math.floor(h/2)}];
    const numDoors = 1 + Math.floor(Math.random() * 2);
    for(let i=0; i<numDoors; i++) {
        const door = doorSides[Math.floor(Math.random() * doorSides.length)];
        if (door.y > 0 && door.y < height-1 && door.x > 0 && door.x < width-1) {
            grid[door.y][door.x].isWall = false;
            grid[door.y][door.x].isWindow = false;
        }
    }
    for(let ix=x+1; ix<x+w-1; ix++) {
        if (Math.random() < 0.3 && grid[y][ix].isWall) { grid[y][ix].isWindow = true; }
        if (Math.random() < 0.3 && grid[y+h-1][ix].isWall) { grid[y+h-1][ix].isWindow = true; }
    }
    for(let iy=y+1; iy<y+h-1; iy++) {
        if (Math.random() < 0.3 && grid[iy][x].isWall) { grid[iy][x].isWindow = true; }
        if (Math.random() < 0.3 && grid[iy][x+w-1].isWall) { grid[iy][x+w-1].isWindow = true; }
    }
};

export const carveLine = (grid: GridCell[][], width: number, height: number, x0: number, y0: number, x1: number, y1: number, thickness: number) => {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = (x0 < x1) ? 1 : -1;
    const sy = (y0 < y1) ? 1 : -1;
    let err = dx - dy;
    let x = Math.floor(x0), y = Math.floor(y0);
    const tx = Math.floor(x1), ty = Math.floor(y1);

    while(true) {
        for(let ty = y - Math.floor(thickness/2); ty <= y + Math.floor(thickness/2); ty++) {
            for(let tx = x - Math.floor(thickness/2); tx <= x + Math.floor(thickness/2); tx++) {
                if(tx > 1 && tx < width-2 && ty > 1 && ty < height-2) {
                    grid[ty][tx].isWall = false;
                    grid[ty][tx].isWindow = false;
                    grid[ty][tx].isCover = false;
                }
            }
        }
        if ((x === tx) && (y === ty)) break;
        const e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += sx; }
        if (e2 < dx) { err += dx; y0 += sy; }
    }
};

export const identifyBlocks = (grid: GridCell[][], width: number, height: number): {points: Position[], minX: number, maxX: number, minY: number, maxY: number}[] => {
    const visited = new Set<string>();
    const blocks = [];
    const k = (x:number, y:number) => `${x},${y}`;
    for(let y=1; y<height-1; y++) {
        for(let x=1; x<width-1; x++) {
            if(grid[y][x].isWall && !visited.has(k(x,y))) {
                const points: Position[] = [];
                const queue = [{x,y}];
                visited.add(k(x,y));
                let minX=x, maxX=x, minY=y, maxY=y;
                while(queue.length > 0) {
                    const p = queue.pop()!;
                    points.push(p);
                    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
                    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
                    const nbs = [{x: p.x+1, y: p.y}, {x: p.x-1, y: p.y}, {x: p.x, y: p.y+1}, {x: p.x, y: p.y-1}];
                    for(const n of nbs) {
                        if (n.x>0 && n.x<width-1 && n.y>0 && n.y<height-1 && grid[n.y][n.x].isWall && !visited.has(k(n.x, n.y))) {
                            visited.add(k(n.x, n.y));
                            queue.push(n);
                        }
                    }
                }
                if(points.length > 20) blocks.push({points, minX, maxX, minY, maxY});
                else points.forEach(p => { grid[p.y][p.x].isWall = false; grid[p.y][p.x].isCover = true; });
            }
        }
    }
    return blocks;
};

export const processCityBlock = (grid: GridCell[][], block: {points: Position[], minX: number, maxX: number, minY: number, maxY: number}) => {
    const perimeter = new Set<string>();
    const interior: Position[] = [];
    block.points.forEach(p => {
        let isPerimeter = false;
        const nbs = [{x: p.x+1, y: p.y}, {x: p.x-1, y: p.y}, {x: p.x, y: p.y+1}, {x: p.x, y: p.y-1}];
        for(const n of nbs) if (!grid[n.y][n.x].isWall) isPerimeter = true;
        if(isPerimeter) perimeter.add(`${p.x},${p.y}`);
        else interior.push(p);
    });
    interior.forEach(p => grid[p.y][p.x].isWall = false);
    const type = Math.random();
    if (type < 0.15) {
        perimeter.forEach(s => { const [x,y] = s.split(',').map(Number); grid[y][x].isWall = false; if(Math.random() < 0.3) grid[y][x].isCover = true; });
        interior.forEach(p => { if(Math.random() < 0.1) grid[p.y][p.x].isCover = true; });
        return;
    }
    let doorCount = 0;
    perimeter.forEach(s => {
        const [x,y] = s.split(',').map(Number);
        if (Math.random() < 0.2) grid[y][x].isWindow = true; 
        if (Math.random() < 0.05 && doorCount < 3) { grid[y][x].isWall = false; grid[y][x].isWindow = false; doorCount++; }
    });
    const partitions = Math.floor(Math.sqrt(interior.length) / 4);
    for(let i=0; i<partitions; i++) {
        const start = interior[Math.floor(Math.random() * interior.length)];
        const dir = Math.random() > 0.5 ? {x:1, y:0} : {x:0, y:1};
        let cx = start.x, cy = start.y;
        while(!grid[cy][cx].isWall) { grid[cy][cx].isWall = true; cx += dir.x; cy += dir.y; }
        cx = start.x - dir.x; cy = start.y - dir.y;
        while(!grid[cy][cx].isWall) { grid[cy][cx].isWall = true; cx -= dir.x; cy -= dir.y; }
        if(Math.random() > 0.1) grid[start.y][start.x].isWall = false;
    }
};

export const ensureSpawnSafety = (grid: GridCell[][], width: number, height: number) => {
    for(let y=2; y<height-2; y++) for(let x=2; x<12; x++) { grid[y][x].isWall = false; grid[y][x].isWindow = false; }
    for(let y=2; y<height-2; y++) for(let x=width-12; x<width-2; x++) { grid[y][x].isWall = false; grid[y][x].isWindow = false; }
};

export const findSafeSpawn = (map: GameMap, cx: number, cy: number, r: number): Position => {
   for(let attempt=0; attempt<50; attempt++) {
      const tx = Math.floor(cx + (Math.random() * r * 2) - r);
      const ty = Math.floor(cy + (Math.random() * r * 2) - r);
      if (tx >= 1 && tx < map.width-1 && ty >= 1 && ty < map.height-1) {
         const cell = map.grid[ty][tx];
         if (!cell.isWall && !cell.isVoid && (!cell.isWindow || cell.isBroken)) {
             let walls = 0; for(let dy=-1; dy<=1; dy++) for(let dx=-1; dx<=1; dx++) if(map.grid[ty+dy][tx+dx].isWall) walls++;
             if (walls < 5) return {x: tx + 0.5, y: ty + 0.5};
         }
      }
   }
   return {x: cx, y: cy}; 
};
