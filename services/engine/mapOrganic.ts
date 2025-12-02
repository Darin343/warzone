
import { GridCell, Position, GameMap, SpawnZone, Flag, Team } from "../../types";
import { distance } from "./utils";
import { drawRect, createBuilding } from "./mapBuilders";

export const createOrganicMap = (width: number, height: number): { map: GameMap, spawnZones: SpawnZone[], flags: Flag[] } => {
    const grid: GridCell[][] = [];
    
    // 1. Initialize as ALL VOID
    for (let y = 0; y < height; y++) {
        const row: GridCell[] = [];
        for (let x = 0; x < width; x++) {
            row.push({ x, y, isWall: false, isWindow: false, isCover: false, isBroken: false, isCrater: false, cost: 1, isVoid: true, isRoad: false });
        }
        grid.push(row);
    }

    const centerX = Math.floor(width / 2);
    const centerY = Math.floor(height / 2);
    
    const radiusX = width * 0.45;
    const radiusY = height * 0.35;

    // 2. Generate Organic Polygon
    const numPoints = 24;
    const points: Position[] = [];
    const angleStep = (Math.PI * 2) / numPoints;

    for (let i = 0; i < numPoints; i++) {
        const angle = i * angleStep;
        const rVar = 1.0 + (Math.random() - 0.5) * 0.3;
        points.push({
            x: centerX + Math.cos(angle) * radiusX * rVar,
            y: centerY + Math.sin(angle) * radiusY * rVar
        });
    }
    points.push(points[0]);

    const setWall = (x: number, y: number) => {
        if (x >= 0 && x < width && y >= 0 && y < height) {
            grid[y][x].isWall = true;
            grid[y][x].isVoid = false;
        }
    };

    const drawLine = (p0: Position, p1: Position) => {
        let x0 = Math.floor(p0.x);
        let y0 = Math.floor(p0.y);
        const x1 = Math.floor(p1.x);
        const y1 = Math.floor(p1.y);

        const dx = Math.abs(x1 - x0);
        const dy = Math.abs(y1 - y0);
        const sx = (x0 < x1) ? 1 : -1;
        const sy = (y0 < y1) ? 1 : -1;
        let err = dx - dy;

        let safety = 0;
        while (true) {
            safety++;
            if (safety > 10000) break; 
            setWall(x0, y0);
            setWall(x0+1, y0); 
            setWall(x0, y0+1);

            if (x0 === x1 && y0 === y1) break;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; x0 += sx; }
            if (e2 < dx) { err += dx; y0 += sy; }
        }
    };

    for (let i = 0; i < points.length - 1; i++) {
        drawLine(points[i], points[i+1]);
    }

    // 4. Flood Fill
    const queue: Position[] = [{x: centerX, y: centerY}];
    if (grid[centerY][centerX].isVoid) grid[centerY][centerX].isVoid = false;

    const visited = new Set<string>();
    visited.add(`${centerX},${centerY}`);

    let fillSafety = 0;
    while(queue.length > 0 && fillSafety < width * height) {
        fillSafety++;
        const p = queue.shift()!;
        const neighbors = [
            {x: p.x+1, y: p.y}, {x: p.x-1, y: p.y}, 
            {x: p.x, y: p.y+1}, {x: p.x, y: p.y-1}
        ];
        
        for(const n of neighbors) {
            if (n.x >= 0 && n.x < width && n.y >= 0 && n.y < height) {
                const key = `${n.x},${n.y}`;
                if (!visited.has(key)) {
                    const cell = grid[n.y][n.x];
                    if (cell.isVoid && !cell.isWall) {
                        cell.isVoid = false;
                        visited.add(key);
                        queue.push(n);
                    }
                }
            }
        }
    }

    // 4b. Prune Outer Walls
    const wallsToRemove: Position[] = [];
    for(let y = 0; y < height; y++) {
        for(let x = 0; x < width; x++) {
            if (grid[y][x].isWall) {
                let hasInteriorNeighbor = false;
                const radius = 2;
                for(let dy = -radius; dy <= radius; dy++) {
                    for(let dx = -radius; dx <= radius; dx++) {
                        const ny = y + dy;
                        const nx = x + dx;
                        if (ny >= 0 && ny < height && nx >= 0 && nx < width) {
                            const n = grid[ny][nx];
                            if (!n.isVoid && !n.isWall) {
                                hasInteriorNeighbor = true;
                                break;
                            }
                        }
                    }
                    if (hasInteriorNeighbor) break;
                }
                if (!hasInteriorNeighbor) {
                    wallsToRemove.push({x, y});
                }
            }
        }
    }
    wallsToRemove.forEach(p => {
        grid[p.y][p.x].isWall = false;
        grid[p.y][p.x].isVoid = true;
    });

    // 5. Generate Dynamic Bases
    const getBaseLocation = (angleCenter: number, spread: number): Position => {
        const angle = angleCenter + (Math.random() - 0.5) * spread;
        let r = 0;
        let lastValid = {x: centerX, y: centerY};
        const maxR = Math.max(width, height);
        while (r < maxR) {
            const tx = Math.floor(centerX + Math.cos(angle) * r);
            const ty = Math.floor(centerY + Math.sin(angle) * r);
            if (tx<0||tx>=width||ty<0||ty>=height || grid[ty][tx].isWall || grid[ty][tx].isVoid) break;
            lastValid = {x: tx, y: ty};
            r++;
        }
        const pushBack = 25; 
        return {
            x: Math.floor(lastValid.x - Math.cos(angle) * pushBack),
            y: Math.floor(lastValid.y - Math.sin(angle) * pushBack)
        };
    };

    const baseBluePos = getBaseLocation(Math.PI, 0.5);
    const baseOrangePos = getBaseLocation(0, 0.5);

    const buildCompoundBase = (centerPos: Position) => {
        const numRects = 2 + Math.floor(Math.random() * 2);
        let minX = width, maxX = 0, minY = height, maxY = 0;

        for (let i = 0; i < numRects; i++) {
            const w = 14 + Math.floor(Math.random() * 8);
            const h = 12 + Math.floor(Math.random() * 8);
            const offsetX = (Math.random() - 0.5) * 10;
            const offsetY = (Math.random() - 0.5) * 10;
            
            const x = Math.floor(Math.max(2, Math.min(width - w - 2, centerPos.x + offsetX - w/2)));
            const y = Math.floor(Math.max(2, Math.min(height - h - 2, centerPos.y + offsetY - h/2)));

            drawRect(grid, width, height, x, y, w, h, 'clear');

            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x + w);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y + h);
        }

        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    };

    const zoneBlueRect = buildCompoundBase(baseBluePos);
    const zoneOrangeRect = buildCompoundBase(baseOrangePos);

    // 6. Generate Rural Villages & Roads
    const villageCenters: Position[] = [];
    const area = width * height;
    const villageCount = Math.max(1, Math.min(4, Math.floor(area / 6000)));

    for(let i=0; i < 50; i++) { 
        if (villageCenters.length >= villageCount) break;
        
        const tx = Math.floor(10 + Math.random() * (width - 20));
        const ty = Math.floor(10 + Math.random() * (height - 20));
        
        if (grid[ty][tx].isVoid || grid[ty][tx].isWall) continue;
        if (distance({x: tx, y: ty}, baseBluePos) < 40) continue;
        if (distance({x: tx, y: ty}, baseOrangePos) < 40) continue;
        let tooClose = false;
        for (const v of villageCenters) { if (distance({x:tx, y:ty}, v) < 35) tooClose = true; }
        if (tooClose) continue;

        villageCenters.push({x: tx, y: ty});
    }

    const roadPoints = [baseBluePos, ...villageCenters, baseOrangePos];
    
    const drawOrganicRoad = (p0: Position, p1: Position, depth: number = 0) => {
        const dist = distance(p0, p1);
        
        if (dist < 4 || depth > 5) {
            let x = Math.floor(p0.x);
            let y = Math.floor(p0.y);
            const endX = Math.floor(p1.x);
            const endY = Math.floor(p1.y);

            const dx = Math.abs(endX - x);
            const dy = Math.abs(endY - y);
            const sx = (x < endX) ? 1 : -1;
            const sy = (y < endY) ? 1 : -1;
            let err = dx - dy;

            let safety = 0;
            while (true) {
                safety++;
                if (safety > 5000) break; 

                for(let dy=0; dy<=1; dy++) {
                    for(let dx=0; dx<=1; dx++) {
                        if (y+dy >= 0 && y+dy < height && x+dx >= 0 && x+dx < width) {
                            const cell = grid[y+dy][x+dx];
                            if (!cell.isVoid) {
                                cell.isRoad = true;
                                cell.isWall = false; 
                                cell.isWindow = false;
                                cell.isCover = false;
                                cell.cost = 0.25; 
                            }
                        }
                    }
                }

                if (x === endX && y === endY) break;
                const e2 = 2 * err;
                if (e2 > -dy) { err -= dy; x += sx; }
                if (e2 < dx) { err += dx; y += sy; }
            }
            return;
        }

        const midX = (p0.x + p1.x) / 2;
        const midY = (p0.y + p1.y) / 2;
        
        const nx = -(p1.y - p0.y);
        const ny = (p1.x - p0.x);
        
        const displacement = (Math.random() - 0.5) * (dist * 0.4); 
        const len = Math.sqrt(nx*nx + ny*ny);
        
        if (len < 0.001) {
             drawOrganicRoad(p0, p1, 10); 
             return;
        }

        const offsetX = (nx / len) * displacement;
        const offsetY = (ny / len) * displacement;

        const midPoint = {
            x: midX + offsetX,
            y: midY + offsetY
        };

        drawOrganicRoad(p0, midPoint, depth + 1);
        drawOrganicRoad(midPoint, p1, depth + 1);
    };

    for(let i=0; i<roadPoints.length-1; i++) {
        drawOrganicRoad(roadPoints[i], roadPoints[i+1]);
    }
    if (villageCenters.length > 2) {
        drawOrganicRoad(villageCenters[0], villageCenters[villageCenters.length-1]);
    }

    villageCenters.forEach(center => {
        const numBuildings = 8 + Math.floor(Math.random() * 8);
        for(let i=0; i<numBuildings; i++) {
             const bx = Math.floor(center.x + (Math.random()-0.5) * 35);
             const by = Math.floor(center.y + (Math.random()-0.5) * 35);
             const bw = 6 + Math.floor(Math.random() * 6);
             const bh = 5 + Math.floor(Math.random() * 6);

             if (bx > 2 && bx+bw < width-2 && by > 2 && by+bh < height-2) {
                 let clear = true;
                 for(let y=by-1; y<by+bh+1; y++) {
                     for(let x=bx-1; x<bx+bw+1; x++) {
                         if (grid[y][x].isVoid || grid[y][x].isRoad || grid[y][x].isWall) clear = false;
                     }
                 }
                 if (clear) {
                     createBuilding(grid, width, height, bx, by, bw, bh);
                 }
             }
        }
    });


    const spawnZones: SpawnZone[] = [
        { team: Team.BLUE, ...zoneBlueRect },
        { team: Team.ORANGE, ...zoneOrangeRect }
    ];

    const flags: Flag[] = [
        { id: 'flag-blue', team: Team.BLUE, position: baseBluePos, homePosition: { ...baseBluePos }, isHome: true, isDropped: false, carrierId: null },
        { id: 'flag-orange', team: Team.ORANGE, position: baseOrangePos, homePosition: { ...baseOrangePos }, isHome: true, isDropped: false, carrierId: null }
    ];

    return { 
        map: { width, height, grid },
        spawnZones,
        flags
    };
};
