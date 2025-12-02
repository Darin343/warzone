
import { Vehicle, Squad, Soldier, Position, VehicleType, VehicleState } from "../../types";
import { distance } from "./utils";
import { ATTACK_HELI_RANGE } from "../../constants";

export const SQUAD_NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet", "Kilo", "Lima", "Mike", "November", "Oscar"];

export const calculateHeliStrikePath = (heli: Vehicle, squads: Squad[], currentSoldiers: Soldier[], vehicles: Vehicle[]): Position[] => {
    // Priority: Tanks > Clusters of Enemies
    const enemyTanks = vehicles.filter(v => v.team !== heli.team && v.type === VehicleType.TANK && v.hp > 0 && v.state !== VehicleState.WRECKED);
    
    if (enemyTanks.length > 0) {
        // Target nearest tank
        let nearestDist = 9999;
        let bestTarget = enemyTanks[0].position;
        enemyTanks.forEach(t => {
            const d = distance(heli.position, t.position);
            if (d < nearestDist) { nearestDist = d; bestTarget = t.position; }
        });
        
        // Strafe path through tank
        const dx = bestTarget.x - heli.position.x;
        const dy = bestTarget.y - heli.position.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const dirX = dist > 1 ? dx / dist : Math.cos(heli.rotation);
        const dirY = dist > 1 ? dy / dist : Math.sin(heli.rotation);
        const extension = 20;
        return [{x: bestTarget.x + (dirX * extension), y: bestTarget.y + (dirY * extension)}];
    }

    // 1. Collect all known enemy positions from squads
    const knownEnemies = squads.filter(s => s.team === heli.team).flatMap(s => s.knownEnemies);
    
    // 2. Add enemies the heli itself can currently see
    const heliVisibleEnemies = currentSoldiers.filter(s => s.team !== heli.team && s.hp > 0 && distance(s.position, heli.position) < ATTACK_HELI_RANGE).map(s => s.position);
    
    // Merge potential targets
    const allTargets = [...knownEnemies, ...heliVisibleEnemies];
    
    if (allTargets.length === 0) {
        // Patrol pattern if no enemies
        const centerX = 60; // Approximate center
        const centerY = 45;
        
        const distToCenter = distance(heli.position, {x: centerX, y: centerY});
        
        let targetX, targetY;
        
        if (distToCenter > 30) {
             targetX = centerX + (Math.random()-0.5)*20;
             targetY = centerY + (Math.random()-0.5)*20;
        } else {
             const orbitAngle = heli.rotation + (Math.PI / 4);
             targetX = heli.position.x + Math.cos(orbitAngle) * 40;
             targetY = heli.position.y + Math.sin(orbitAngle) * 40;
        }

        return [{ x: targetX, y: targetY }];
    }

    // 3. Find density
    let bestTarget = allTargets[0];
    let maxNeighbors = -1;

    const checkCount = Math.min(allTargets.length, 10);
    
    for (let i = 0; i < checkCount; i++) {
        const sample = allTargets[Math.floor(Math.random() * allTargets.length)];
        const neighbors = allTargets.filter(e => distance(sample, e) < 15).length;
        if (neighbors > maxNeighbors) {
            maxNeighbors = neighbors;
            bestTarget = sample;
        }
    }

    // 4. Calculate Strafe Path
    const dx = bestTarget.x - heli.position.x;
    const dy = bestTarget.y - heli.position.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    const dirX = dist > 1 ? dx / dist : Math.cos(heli.rotation);
    const dirY = dist > 1 ? dy / dist : Math.sin(heli.rotation);

    const extension = 30;
    const targetX = bestTarget.x + (dirX * extension);
    const targetY = bestTarget.y + (dirY * extension);

    return [{x: targetX, y: targetY}];
}
