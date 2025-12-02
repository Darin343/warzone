
import { GridCell, Position, GameMap, SpawnZone, Flag, Team, VehicleType, GameState, VehicleState } from "../../types";
import { createEmptyMap, createBuilding, drawRect, carveLine, identifyBlocks, processCityBlock, ensureSpawnSafety, findSafeSpawn } from "./mapBuilders";
import { createOrganicMap } from "./mapOrganic";

export { findSafeSpawn } from "./mapBuilders";

export const createMap = (type: number, width: number, height: number): { map: GameMap, spawnZones: SpawnZone[], flags: Flag[] } => {
  if (type === 14) {
      return createOrganicMap(width, height);
  }

  const isComplex = type >= 11;
  const grid = createEmptyMap(width, height, isComplex);

  if (type === 1) { // Urban
      const bWidth = 8, bHeight = 8, gap = 4;
      for(let y=2; y<height-bHeight; y+=bHeight+gap) {
          for(let x=2; x<width-bWidth; x+=bWidth+gap) {
              if (Math.random() > 0.25) createBuilding(grid, width, height, x, y, bWidth + Math.floor(Math.random()*2), bHeight + Math.floor(Math.random()*2));
              else drawRect(grid, width, height, x+2, y+2, bWidth-4, bHeight-4, 'cover');
          }
      }
  } else if (type === 2) { // FOB
      const cx = Math.floor(width/2) - 10, cy = Math.floor(height/2) - 7, cw = 20, ch = 14;
      drawRect(grid, width, height, cx, cy, cw, ch, 'wall'); drawRect(grid, width, height, cx+1, cy+1, cw-2, ch-2, 'clear');
      grid[cy + Math.floor(ch/2)][cx].isWall = false; grid[cy + Math.floor(ch/2)][cx+cw-1].isWall = false;
      createBuilding(grid, width, height, cx+3, cy+3, 5, 4); createBuilding(grid, width, height, cx+3, cy+ch-7, 5, 4); createBuilding(grid, width, height, cx+cw-8, cy+3, 5, 8);
      for(let i=0; i<30; i++) { const rx = Math.floor(Math.random() * width), ry = Math.floor(Math.random() * height); if (!grid[ry][rx].isWall) grid[ry][rx].isCover = true; }
  } else if (type === 3) { // Siege
      const fortW = Math.floor(width * 0.4), fortH = Math.floor(height * 0.6), fortX = 10, fortY = Math.floor((height - fortH) / 2);
      drawRect(grid, width, height, fortX, fortY, fortW, fortH, 'wall'); drawRect(grid, width, height, fortX + 2, fortY + 2, fortW - 4, fortH - 4, 'clear');
      drawRect(grid, width, height, fortX + fortW - 2, Math.floor(height / 2) - 3, 4, 6, 'clear');
      createBuilding(grid, width, height, fortX + 5, fortY + 5, 10, 10);
      for(let x = fortX + fortW + 10; x < width - 10; x += 10) for(let y = 10; y < height - 10; y += 15) if (Math.random() > 0.3) drawRect(grid, width, height, x, y, 2, 6, 'cover');
  } else if (type === 4) { // Village
      for(let i=0; i<16; i++) {
          const w = 5 + Math.floor(Math.random() * 3), h = 5 + Math.floor(Math.random() * 3);
          const x = Math.floor(Math.random() * (width - w - 2)) + 1, y = Math.floor(Math.random() * (height - h - 2)) + 1;
          let clear = true; for(let iy=y; iy<y+h; iy++) for(let ix=x; ix<x+w; ix++) if(grid[iy][ix].isWall) clear=false;
          if (clear) createBuilding(grid, width, height, x, y, w, h);
      }
      for(let i=0; i<60; i++) { const x = Math.floor(Math.random() * width), y = Math.floor(Math.random() * height); if(!grid[y][x].isWall) grid[y][x].isCover = true; }
  } else if (type === 5) { // Bunker
      for(let y=0; y<height; y++) for(let x=0; x<width; x++) if (Math.random() < 0.35) grid[y][x].isWall = true;
      for(let iter=0; iter<3; iter++) {
          const newGrid = JSON.parse(JSON.stringify(grid));
          for(let y=1; y<height-1; y++) for(let x=1; x<width-1; x++) {
              let walls = 0; for(let dy=-1; dy<=1; dy++) for(let dx=-1; dx<=1; dx++) if (grid[y+dy][x+dx].isWall) walls++;
              if (walls > 4) newGrid[y][x].isWall = true; else if (walls < 4) newGrid[y][x].isWall = false;
          }
          for(let y=0; y<height; y++) for(let x=0; x<width; x++) grid[y][x].isWall = newGrid[y][x].isWall;
      }
      const midY = Math.floor(height/2);
      for(let x=1; x<width-1; x++) { grid[midY][x].isWall = false; if (Math.random() < 0.6) grid[midY+1][x].isWall = false; if (Math.random() < 0.6) grid[midY-1][x].isWall = false; }
  } else if (type === 6) { // Canyon
      const amplitude = height / 4, frequency = 2.5;
      for (let x = 0; x < width; x++) {
          const center = (height / 2) + Math.sin((x / width) * Math.PI * frequency) * amplitude;
          const canyonWidth = 8 + (x % 5);
          for (let y = 0; y < height; y++) {
              if (y < center - canyonWidth || y > center + canyonWidth) grid[y][x].isWall = true;
              else { grid[y][x].isWall = false; if (Math.random() < 0.08) grid[y][x].isCover = true; }
          }
      }
  } else if (type === 7) { // Industrial
      const bW = 24, bH = 16, sX = Math.floor((width - (bW * 3)) / 4);
      [{x: sX, y: 15}, {x: sX * 2 + bW, y: height - 15 - bH}, {x: sX * 3 + bW * 2, y: 15}].forEach(loc => {
          createBuilding(grid, width, height, loc.x, loc.y, bW, bH);
          for(let cy = loc.y + 2; cy < loc.y + bH - 2; cy+=2) for(let cx = loc.x + 2; cx < loc.x + bW - 2; cx+=2) if (Math.random() > 0.3) grid[cy][cx].isCover = true;
      });
  } else if (type === 8) { // Container
      createBuilding(grid, width, height, 10, 10, 15, 12);
      for(let y=10; y<height-10; y+=8) for(let x=10; x<width-10; x+=16) {
          if (x < 30 && y < 30) continue;
          if (Math.random() > 0.2) { if (Math.random() > 0.7) drawRect(grid, width, height, x, y, 4, 12, 'wall'); else drawRect(grid, width, height, x, y, 12, 4, 'wall'); }
      }
  } else if (type === 9) { // Bridge
      const riverX = Math.floor(width / 2), riverW = 10;
      for(let y=0; y<height; y++) for(let x=riverX; x<riverX+riverW; x++) grid[y][x].isWall = true;
      drawRect(grid, width, height, riverX-2, Math.floor(height/2)-4, riverW+4, 8, 'clear');
      for(let x=riverX; x<riverX+riverW; x++) { grid[Math.floor(height*0.2)][x].isWall = false; if (Math.random() > 0.5) grid[Math.floor(height*0.2)][x].isCover = true; }
      for(let y=10; y<height-10; y+=15) for(let x=riverX+riverW+5; x<width-10; x+=15) if (Math.random() > 0.4) createBuilding(grid, width, height, x, y, 10, 8);
  } else if (type === 10) { // Summit
      const cx = Math.floor(width * 0.65), cy = Math.floor(height / 2), r = 25;
      for(let y=0; y<height; y++) for(let x=0; x<width; x++) if (Math.abs(Math.sqrt((x-cx)**2 + (y-cy)**2) - r) < 2) grid[y][x].isWall = true;
      [{x: cx, y: cy-r}, {x: cx, y: cy+r}, {x: cx-r, y: cy}, {x: cx+r, y: cy}].forEach(rm => drawRect(grid, width, height, Math.floor(rm.x)-3, Math.floor(rm.y)-3, 6, 6, 'clear'));
      for(let y=cy-r+4; y<cy+r-4; y++) for(let x=cx-r+4; x<cx+r-4; x++) if (Math.sqrt((x-cx)**2 + (y-cy)**2) < r-4 && Math.random() < 0.15) grid[y][x].isCover = true;
  } else if (type === 11) { // Metro
      for(let i=0; i<3; i++) {
          const a = (Math.random() * Math.PI), cx = width/2 + (Math.random()-0.5)*20, cy = height/2 + (Math.random()-0.5)*20, l = width * 1.5;
          carveLine(grid, width, height, Math.floor(cx+Math.cos(a)*l), Math.floor(cy+Math.sin(a)*l), Math.floor(cx-Math.cos(a)*l), Math.floor(cy-Math.sin(a)*l), 5);
      }
      for(let i=0; i<15; i++) {
          const x0 = Math.floor(Math.random()*width), y0 = Math.floor(Math.random()*height), a = Math.floor(Math.random()*4) * (Math.PI/4), l = 30 + Math.random() * 40;
          carveLine(grid, width, height, x0, y0, Math.floor(x0+Math.cos(a)*l), Math.floor(y0+Math.sin(a)*l), 3);
      }
      identifyBlocks(grid, width, height).forEach(b => processCityBlock(grid, b));
  } else if (type === 12) { // Old Quarter
      let cracks = 0;
      while(cracks < 40) {
          let cx = Math.random() * width, cy = Math.random() * height, a = Math.random() * Math.PI * 2;
          for(let step=0; step<50; step++) {
              const nx = cx + Math.cos(a), ny = cy + Math.sin(a);
              if(nx<0 || nx>=width || ny<0 || ny>=height) break;
              for(let ty = Math.floor(ny) - 1; ty <= Math.floor(ny) + 1; ty++) for(let tx = Math.floor(nx) - 1; tx <= Math.floor(nx) + 1; tx++) if(tx>0 && tx<width-1 && ty>0 && ty<height-1) { grid[ty][tx].isWall = false; grid[ty][tx].isWindow = false; }
              a += (Math.random() - 0.5) * 0.5; cx = nx; cy = ny;
          }
          cracks++;
      }
      drawRect(grid, width, height, Math.floor(width/2)-8, Math.floor(height/2)-8, 16, 16, 'clear');
      identifyBlocks(grid, width, height).forEach(b => processCityBlock(grid, b));
  } else if (type === 13) { // Corporate
      for(let x=0; x<width; x+=25) carveLine(grid, width, height, x, 0, x, height, 4);
      for(let y=0; y<height; y+=20) carveLine(grid, width, height, 0, y, width, y, 4);
      identifyBlocks(grid, width, height).forEach(b => { if(Math.random() < 0.5) carveLine(grid, width, height, Math.floor((b.minX+b.maxX)/2), b.minY, Math.floor((b.minX+b.maxX)/2), b.maxY, 2); });
      identifyBlocks(grid, width, height).forEach(b => processCityBlock(grid, b));
  }
  
  ensureSpawnSafety(grid, width, height);
  
  // Standard hardcoded spawns for legacy maps
  const spawnZones: SpawnZone[] = [
        { team: Team.BLUE, x: 2, y: 2, w: 8, h: height - 4 },
        { team: Team.ORANGE, x: width - 10, y: 2, w: 8, h: height - 4 }
    ];

  const flags: Flag[] = [
        { id: 'flag-blue', team: Team.BLUE, position: { x: 6, y: height/2 }, homePosition: { x: 6, y: height/2 }, isHome: true, isDropped: false, carrierId: null },
        { id: 'flag-orange', team: Team.ORANGE, position: { x: width - 6, y: height/2 }, homePosition: { x: width - 6, y: height/2 }, isHome: true, isDropped: false, carrierId: null }
    ];

  return { map: { width, height, grid }, spawnZones, flags };
};

export const getVehicleSpawnPoint = (gameState: GameState, team: Team, type: VehicleType, flank?: 'TOP' | 'BOTTOM' | 'CENTER'): Position => {
    if (type === VehicleType.HELICOPTER || type === VehicleType.ATTACK_HELI || type === VehicleType.UAV || type === VehicleType.CUAV || type === VehicleType.MISSILE) {
        const myFlag = gameState.flags.find(f => f.team === team);
        const enemyFlag = gameState.flags.find(f => f.team !== team);
        
        if (myFlag && enemyFlag) {
            const dx = myFlag.homePosition.x - enemyFlag.homePosition.x;
            const dy = myFlag.homePosition.y - enemyFlag.homePosition.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            const dirX = dist > 0 ? dx / dist : 1;
            const dirY = dist > 0 ? dy / dist : 0;
            
            const spawnDist = 40 + Math.random() * 20;
            let spawnY = myFlag.homePosition.y + (dirY * spawnDist);

            if (flank === 'TOP') spawnY -= 50;
            if (flank === 'BOTTOM') spawnY += 50;
            if (!flank) spawnY += (Math.random() - 0.5) * 40;

            return {
                x: myFlag.homePosition.x + (dirX * spawnDist),
                y: spawnY
            };
        } else {
            return { x: team === Team.BLUE ? -40 : gameState.map.width + 40, y: gameState.map.height / 2 };
        }
    }
    
    const spawnZone = gameState.spawnZones.find(z => z.team === team);
    if (spawnZone) {
        let sy = spawnZone.y + Math.random() * spawnZone.h;
        if (flank === 'TOP') sy = spawnZone.y + 2;
        if (flank === 'BOTTOM') sy = spawnZone.y + spawnZone.h - 2;

        for(let i=0; i<10; i++) {
            const tx = spawnZone.x + Math.random() * spawnZone.w;
            const ty = flank ? sy + (Math.random()-0.5)*4 : sy; 

            const pos = findSafeSpawn(gameState.map, tx, ty, 1);
            if (!gameState.map.grid[Math.floor(pos.y)][Math.floor(pos.x)].isVoid) return pos;
        }
        return { x: spawnZone.x + spawnZone.w/2, y: spawnZone.y + spawnZone.h/2 };
    }

    return { x: 0, y: 0 };
};
