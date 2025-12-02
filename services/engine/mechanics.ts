
import { Explosion, Position, Team, Soldier, Vehicle, GameMap, Mine, Flag, SpawnZone, RadioMessage, VehicleState, SoldierState, VehicleType } from "../../types";
import { distance, getNearbyEntities } from "./utils";
import { RESPAWN_TIME, MINE_DAMAGE, MINE_TRIGGER_RADIUS, FLAG_RADIUS, SCORE_CAPTURE, SCORE_RETURN } from "../../constants";

export const spawnExplosion = (pos: Position, radius: number, damage: number, team: Team, source: string = 'GENERIC'): Explosion => {
    return { id: `exp-${Date.now()}-${Math.random()}`, position: pos, radius: 0.1, maxRadius: radius, damage: damage, age: 0, maxAge: 35, team: team, source };
};

export const updateExplosions = (explosions: Explosion[], soldiers: Soldier[], vehicles: Vehicle[], map: GameMap): { explosions: Explosion[] } => {
    const activeExplosions: Explosion[] = [];
    explosions.forEach(exp => {
        exp.age++;
        exp.radius = (exp.age / 10) * exp.maxRadius;
        if (exp.radius > exp.maxRadius) exp.radius = exp.maxRadius;
        if (exp.age === 5) { 
            const cr = Math.ceil(exp.maxRadius);
            const cx = Math.floor(exp.position.x), cy = Math.floor(exp.position.y);
            for (let y = cy - cr; y <= cy + cr; y++) for (let x = cx - cr; x <= cx + cr; x++) if (y >= 0 && y < map.height && x >= 0 && x < map.width && distance({x,y}, exp.position) < exp.maxRadius * 0.8) map.grid[y][x].isCrater = true;
            for (let y = cy - cr; y <= cy + cr; y++) for (let x = cx - cr; x <= cx + cr; x++) if (y >= 0 && y < map.height && x >= 0 && x < map.width && distance({x,y}, exp.position) < exp.maxRadius && !map.grid[y][x].isVehicleWreck && !map.grid[y][x].isVoid) { map.grid[y][x].isWall = false; map.grid[y][x].isCover = false; map.grid[y][x].isWindow = false; map.grid[y][x].isBroken = true; }

            // Damage Soldiers
            soldiers.forEach(s => {
                if (s.hp > 0 && distance(s.position, exp.position) < exp.maxRadius) {
                    s.hp -= exp.damage * (1 - (distance(s.position, exp.position) / exp.maxRadius));
                    if (s.hp <= 0) { s.state = SoldierState.DEAD; s.respawnTimer = RESPAWN_TIME; }
                }
            });

            // Damage Vehicles
            vehicles.forEach(v => {
                if (v.hp > 0 && v.state !== VehicleState.WRECKED && v.team !== exp.team && v.type !== VehicleType.UAV && v.type !== VehicleType.CUAV) {
                     if (distance(v.position, exp.position) < exp.maxRadius) {
                         let damage = exp.damage * (1 - (distance(v.position, exp.position) / exp.maxRadius));

                         // Anti-Tank Damage Multipliers
                         if (v.type === VehicleType.TANK) {
                             if (exp.source === 'MISSILE') damage *= 5.0; // Cruise Missiles deal massive damage to tanks (Anti-Armor)
                             if (exp.source === 'DRONE') damage *= 10.0; // Drones deal 10x damage (Targeted Weakpoints)
                         }

                         v.hp -= damage;
                     }
                }
            });
        }
        if (exp.age < exp.maxAge) activeExplosions.push(exp);
    });
    return { explosions: activeExplosions };
};

export const updateMines = (mines: Mine[], grid: Map<string, string[]>, soldierMap: Map<string, Soldier>, explosions: Explosion[]): { activeMines: Mine[], newExplosions: Explosion[] } => {
    const activeMines: Mine[] = [];
    const newExplosions: Explosion[] = [];
    
    mines.forEach(mine => {
        if (!mine.active) return;
        let detonated = false;
        
        // Chain Reaction: Check if mine is caught in an explosion
        for (const exp of explosions) {
             if (distance(mine.position, exp.position) < exp.maxRadius) {
                 detonated = true;
                 newExplosions.push(spawnExplosion(mine.position, 2.5, MINE_DAMAGE, mine.team, 'MINE'));
                 break;
             }
        }

        if (!detonated) {
            // Optimized Spatial Check: Only check soldiers in the mine's immediate grid cells
            const minePos = mine.position;
            const nearbySoldiers = getNearbyEntities(minePos, grid, soldierMap);

            for (const s of nearbySoldiers) {
                if (s.hp > 0 && s.team !== mine.team && distance(s.position, mine.position) < MINE_TRIGGER_RADIUS) {
                    detonated = true;
                    newExplosions.push(spawnExplosion(mine.position, 2.5, MINE_DAMAGE, mine.team, 'MINE'));
                    break;
                }
            }
        }
        
        if (!detonated) {
            activeMines.push(mine);
        }
    });

    return { activeMines, newExplosions };
}

export const updateFlags = (flags: Flag[], soldiers: Soldier[], spawnZones: SpawnZone[], currentCapturesBlue: number, currentCapturesOrange: number): { updatedFlags: Flag[], events: RadioMessage[], scoreBlue: number, scoreOrange: number, blueCaps: number, orangeCaps: number } => {
    let updatedFlags = [...flags];
    let scoreBlue = 0, scoreOrange = 0, blueCaps = 0, orangeCaps = 0;
    const events: RadioMessage[] = [];

    updatedFlags = updatedFlags.map(flag => {
        let newFlag = { ...flag };
        if (newFlag.carrierId) {
            const carrier = soldiers.find(s => s.id === newFlag.carrierId);
            if (!carrier || carrier.state === SoldierState.DEAD) {
                newFlag.carrierId = null; newFlag.isDropped = true; if (carrier) newFlag.position = { ...carrier.position };
                events.push({ id: `flag-drop-${Date.now()}`, senderId: 'SYS', type: 'alert', timestamp: Date.now(), content: `${newFlag.team} Flag dropped!` });
            } else {
                newFlag.position = { ...carrier.position };
                const homeZone = spawnZones.find(z => z.team !== newFlag.team);
                if (homeZone && newFlag.position.x >= homeZone.x && newFlag.position.x <= homeZone.x + homeZone.w && newFlag.position.y >= homeZone.y && newFlag.position.y <= homeZone.y + homeZone.h) {
                    if (newFlag.team === Team.BLUE) { scoreOrange += SCORE_CAPTURE; orangeCaps++; } else { scoreBlue += SCORE_CAPTURE; blueCaps++; }
                    newFlag.carrierId = null; newFlag.isDropped = false; newFlag.isHome = true; newFlag.position = { ...newFlag.homePosition };
                    events.push({ id: `flag-cap-${Date.now()}`, senderId: 'command', type: 'command', timestamp: Date.now(), content: `${newFlag.team} Flag captured!` });
                }
            }
        }
        if (!newFlag.carrierId && !newFlag.isHome) {
            soldiers.forEach(s => {
                if (s.hp > 0 && distance(s.position, newFlag.position) < FLAG_RADIUS) {
                    if (s.team !== newFlag.team) {
                        newFlag.carrierId = s.id; newFlag.isDropped = false; newFlag.isHome = false;
                        events.push({ id: `flag-take-${Date.now()}`, senderId: 'SYS', type: 'alert', timestamp: Date.now(), content: `${newFlag.team} Flag taken by ${s.squadId}!` });
                    } else if (newFlag.isDropped) {
                        newFlag.isDropped = false; newFlag.isHome = true; newFlag.position = { ...newFlag.homePosition };
                        if (s.team === Team.BLUE) scoreBlue += SCORE_RETURN; else scoreOrange += SCORE_RETURN;
                        events.push({ id: `flag-ret-${Date.now()}`, senderId: 'SYS', type: 'chatter', timestamp: Date.now(), content: `${newFlag.team} Flag returned.` });
                    }
                }
            });
        }
        if (newFlag.isHome && !newFlag.carrierId) {
             soldiers.forEach(s => {
                if (s.hp > 0 && s.team !== newFlag.team && distance(s.position, newFlag.position) < FLAG_RADIUS) {
                     newFlag.carrierId = s.id; newFlag.isHome = false; newFlag.isDropped = false;
                     events.push({ id: `flag-take-${Date.now()}`, senderId: 'SYS', type: 'alert', timestamp: Date.now(), content: `${newFlag.team} Flag stolen!` });
                }
             });
        }
        return newFlag;
    });
    return { updatedFlags, events, scoreBlue, scoreOrange, blueCaps, orangeCaps };
};
