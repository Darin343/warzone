
import { Squad, Soldier, Flag, GameMap, SquadType, Team, Position } from "../../types";
import { distance } from "./utils";
import { findSafeSpawn } from "./maps";
import { ARRIVAL_THRESHOLD } from "../../constants";

export const updateSquadTactics = (squads: Squad[], soldiers: Soldier[], flags: Flag[], map: GameMap, time: number): Squad[] => {
    return squads.map(squad => {
        if (squad.orders) {
            const members = soldiers.filter(s => s.squadId === squad.id && s.hp > 0);
            if (members.length > 0) {
                let allArrived = true;
                for (const m of members) {
                    if (distance(m.position, squad.orders) > ARRIVAL_THRESHOLD) {
                        allArrived = false;
                        break;
                    }
                }
                
                if (allArrived) {
                    return { ...squad, orders: null, patrolTarget: null };
                }
            }
        }

        const idHash = squad.id.charCodeAt(squad.id.length-1);
        if ((time + idHash) % 120 !== 0) return squad;
        const members = soldiers.filter(s => s.squadId === squad.id && s.hp > 0);
        if (members.length === 0) return squad;
        const squadCenter = members[0].position; 

        if (squad.type === SquadType.DEFENDER) {
            const homeFlag = flags.find(f => f.team === squad.team);
            let nearestThreat: Position | null = null;
            let minDist = 9999;
            
            if (homeFlag) {
                squad.knownEnemies.forEach(spot => {
                    const d = distance(homeFlag.position, spot);
                    if (d < minDist) { minDist = d; nearestThreat = spot; }
                });

                if (nearestThreat) {
                    const n = nearestThreat as Position;
                    const f = homeFlag.position;
                    const tx = f.x + (n.x - f.x) * 0.3;
                    const ty = f.y + (n.y - f.y) * 0.3;
                    
                    return { ...squad, patrolTarget: findSafeSpawn(map, tx, ty, 10) };
                }
            }
        }
        else if (squad.type === SquadType.SNIPER) {
             if (squad.knownEnemies.length > 0) {
                 const target = squad.knownEnemies[Math.floor(Math.random() * squad.knownEnemies.length)];
                 const angle = Math.random() * Math.PI * 2;
                 const tx = target.x + Math.cos(angle) * 40;
                 const ty = target.y + Math.sin(angle) * 40;
                 return { ...squad, patrolTarget: findSafeSpawn(map, tx, ty, 5) };
             }
        }

        let reachedPatrol = false;
        if (squad.patrolTarget) { if (distance(squadCenter, squad.patrolTarget) < 8.0) reachedPatrol = true; }

        if (!squad.patrolTarget || reachedPatrol) {
            let newTarget: Position = { x: 0, y: 0 };
            
            if (squad.type === SquadType.DEFENDER) {
                const homeFlag = flags.find(f => f.team === squad.team);
                if (homeFlag) {
                    for(let i=0; i<10; i++) {
                         const test = findSafeSpawn(map, homeFlag.homePosition.x, homeFlag.homePosition.y, 25);
                         if (map.grid[Math.floor(test.y)][Math.floor(test.x)]?.isRoad) {
                             newTarget = test;
                             break;
                         }
                         newTarget = test; 
                    }
                }
            } else if (squad.type === SquadType.MORTAR) {
                const homeFlag = flags.find(f => f.team === squad.team);
                if (homeFlag) {
                    newTarget = findSafeSpawn(map, homeFlag.position.x + (Math.random()-0.5)*30, homeFlag.position.y + (Math.random()-0.5)*30, 10);
                }
            } else {
                const enemyFlag = flags.find(f => f.team !== squad.team);
                if (enemyFlag) {
                    if (Math.random() < 0.4 && squad.type === SquadType.STRIKE) {
                        const midX = map.width / 2;
                        const flankY = Math.random() > 0.5 ? 10 : map.height - 10;
                        newTarget = findSafeSpawn(map, midX + (Math.random()-0.5)*20, flankY, 5);
                    } else {
                        newTarget = findSafeSpawn(map, enemyFlag.homePosition.x + (Math.random()-0.5)*20, enemyFlag.homePosition.y + (Math.random()-0.5)*20, 5);
                    }
                }
            }
            return { ...squad, patrolTarget: newTarget };
        }
        return squad;
    });
};
