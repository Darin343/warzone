
import { Position, GameMap } from "../../types";

interface Node {
  x: number;
  y: number;
  g: number;
  h: number;
  f: number;
  parent: Node | null;
}

export const checkCircleCollision = (pos: Position, radius: number, map: GameMap): boolean => {
    const minX = Math.floor(pos.x - radius);
    const maxX = Math.floor(pos.x + radius);
    const minY = Math.floor(pos.y - radius);
    const maxY = Math.floor(pos.y + radius);

    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            if (y >= 0 && y < map.height && x >= 0 && x < map.width) {
                const cell = map.grid[y][x];
                if (cell.isVoid) return true; // Void is a solid wall for physics
                if (cell.isWall || (cell.isWindow && !cell.isBroken)) {
                    const closestX = Math.max(x, Math.min(pos.x, x + 1));
                    const closestY = Math.max(y, Math.min(pos.y, y + 1));
                    const dx = pos.x - closestX;
                    const dy = pos.y - closestY;
                    if ((dx * dx + dy * dy) < (radius * radius * 0.9)) return true;
                }
            }
        }
    }
    return false;
}

export const hasLineOfSight = (p1: Position, p2: Position, map: GameMap): boolean => {
  let x0 = Math.floor(p1.x);
  let y0 = Math.floor(p1.y);
  const x1 = Math.floor(p2.x);
  const y1 = Math.floor(p2.y);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = (x0 < x1) ? 1 : -1;
  const sy = (y0 < y1) ? 1 : -1;
  let err = dx - dy;

  while (true) {
    if (x0 === x1 && y0 === y1) return true;
    if (x0 >= 0 && x0 < map.width && y0 >= 0 && y0 < map.height) {
      const cell = map.grid[y0][x0];
      if (cell.isVoid) return false;
      if (cell.isWall && !cell.isWindow) return false;
    }
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
};

export const findPath = (start: Position, end: Position, map: GameMap, allowDiagonals = true, canBreakWalls = false, dangerZones: Position[] = []): Position[] => {
  const openList: Node[] = [];
  const closedList: Set<string> = new Set();
  const k = (x: number, y: number) => `${x},${y}`;
  if (end.x < 0 || end.x >= map.width || end.y < 0 || end.y >= map.height) return [];
  
  if (map.grid[Math.floor(end.y)][Math.floor(end.x)].isVoid) return [];

  if (!canBreakWalls && map.grid[Math.floor(end.y)][Math.floor(end.x)].isWall) return [];
  
  openList.push({ x: start.x, y: start.y, g: 0, h: 0, f: 0, parent: null });

  let iterations = 0;
  const MAX_ITERATIONS = 4000; 

  while (openList.length > 0 && iterations < MAX_ITERATIONS) {
    iterations++;
    openList.sort((a, b) => a.f - b.f);
    const current = openList.shift()!;

    if (Math.abs(current.x - end.x) < 1 && Math.abs(current.y - end.y) < 1) {
      const path: Position[] = [];
      let curr: Node | null = current;
      while (curr) {
        path.unshift({ x: curr.x, y: curr.y });
        curr = curr.parent;
      }
      if (path.length > 0 && path[0].x === start.x && path[0].y === start.y) {
          path.shift();
      }
      return path; 
    }
    closedList.add(k(current.x, current.y));

    const neighbors = [
      { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 },
      ...(allowDiagonals ? [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 }] : [])
    ];

    for (const offset of neighbors) {
      const nx = current.x + offset.x;
      const ny = current.y + offset.y;
      if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) continue;
      
      const cell = map.grid[ny][nx];
      if (cell.isVoid) continue; 

      let movementCost = cell.cost;
      
      if (cell.isRoad) movementCost = 0.25;

      if (cell.isWall) {
          if (!canBreakWalls) continue;
          movementCost = 15; 
      } else {
          if (cell.isWindow && !cell.isBroken && !canBreakWalls) continue;
          if (Math.abs(offset.x) === 1 && Math.abs(offset.y) === 1) {
              if (!canBreakWalls) {
                  if (map.grid[current.y][nx].isWall || map.grid[ny][current.x].isWall) continue;
              }
          }
      }
      
      // DANGER ZONE PENALTY (Avoidance)
      if (dangerZones.length > 0) {
          for(const danger of dangerZones) {
              const dx = Math.abs(nx - danger.x);
              const dy = Math.abs(ny - danger.y);
              if (dx < 15 && dy < 15) { // Broad phase
                  const dist = Math.sqrt(dx*dx + dy*dy);
                  if (dist < 12) {
                      movementCost += 20 * (1 - dist/12); 
                  }
              }
          }
      }

      if (closedList.has(k(nx, ny))) continue;

      const gScore = current.g + ((Math.abs(offset.x) + Math.abs(offset.y) === 2 ? 1.4 : 1) * movementCost);
      const hScore = Math.abs(nx - end.x) + Math.abs(ny - end.y); 
      const existingNode = openList.find(n => n.x === nx && n.y === ny);

      if (!existingNode || gScore < existingNode.g) {
        const newNode: Node = { x: nx, y: ny, g: gScore, h: hScore, f: gScore + hScore, parent: current };
        if (!existingNode) openList.push(newNode);
        else { existingNode.g = gScore; existingNode.f = newNode.f; existingNode.parent = current; }
      }
    }
  }
  return []; 
};
