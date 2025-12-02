
import { Position, GameMap, Soldier, GridCell } from "../../types";
import { GRID_SIZE } from "../../constants";

export const distance = (p1: Position, p2: Position) => Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));

export const lerpAngle = (start: number, end: number, t: number) => {
    let diff = end - start;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return start + diff * t;
};

export const findNearestValidPosition = (pos: Position, map: GameMap): Position => {
    const gx = Math.floor(pos.x);
    const gy = Math.floor(pos.y);
    
    const isValid = (x: number, y: number) => {
        if (x < 0 || x >= map.width || y < 0 || y >= map.height) return false;
        const c = map.grid[y][x];
        if (c.isVoid) return false;
        if (c.isWall) return false;
        if (c.isWindow && !c.isBroken) return false;
        
        // Is Isolated?
        let openNeighbors = 0;
        const dirs = [[0,1], [0,-1], [1,0], [-1,0]];
        for(const [dx, dy] of dirs) {
            const nx = x+dx, ny = y+dy;
            if (nx >= 0 && nx < map.width && ny >= 0 && ny < map.height) {
                if (!map.grid[ny][nx].isWall && !map.grid[ny][nx].isVoid) openNeighbors++;
            }
        }
        return openNeighbors > 0;
    };

    if (isValid(gx, gy)) return pos;

    for (let r = 1; r <= 6; r++) {
        for (let y = -r; y <= r; y++) {
            for (let x = -r; x <= r; x++) {
                const tx = gx + x;
                const ty = gy + y;
                if (isValid(tx, ty)) {
                    return { x: tx + 0.5, y: ty + 0.5 };
                }
            }
        }
    }
    return pos; 
};

export const isInCone = (origin: Position, target: Position, facing: number, fov: number): boolean => {
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const angleToTarget = Math.atan2(dy, dx);
    let angleDiff = angleToTarget - facing;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    return Math.abs(angleDiff) <= fov / 2;
};

export const buildSpatialGrid = (soldiers: Soldier[], width: number, height: number) => {
    const grid: Map<string, string[]> = new Map();
    soldiers.forEach(s => {
        if (s.hp <= 0) return;
        const key = `${Math.floor(s.position.x / GRID_SIZE)},${Math.floor(s.position.y / GRID_SIZE)}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key)!.push(s.id);
    });
    return grid;
};

export const getNearbyEntities = (pos: Position, grid: Map<string, string[]>, soldierMap: Map<string, Soldier>) => {
    const gx = Math.floor(pos.x / GRID_SIZE);
    const gy = Math.floor(pos.y / GRID_SIZE);
    const nearby: Soldier[] = [];
    
    for (let y = gy - 1; y <= gy + 1; y++) {
        for (let x = gx - 1; x <= gx + 1; x++) {
            const key = `${x},${y}`;
            const ids = grid.get(key);
            if (ids) {
                ids.forEach(id => {
                    const s = soldierMap.get(id);
                    if (s) nearby.push(s);
                });
            }
        }
    }
    return nearby;
};
