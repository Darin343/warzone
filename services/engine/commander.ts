
import { GameState, Vehicle, RadioMessage, Team, VehicleState, VehicleType, CommanderType } from "../../types";
import { ENEMY_CMD_TICK_RATE, COST_UAV, COST_JEEP, COST_REINFORCE, COST_MISSILE, COST_TANK, COST_ATTACK_HELI, COST_DRONE, UAV_DURATION, TANK_HP, ATTACK_HELI_DURATION, ATTACK_HELI_HP } from "../../constants";
import { getVehicleSpawnPoint } from "./maps";

export const updateEnemyCommander = (state: GameState): { points: number, vehicles: Vehicle[], radioLog: RadioMessage[] } => {
    let newPoints = state.enemyPoints;
    const newVehicles: Vehicle[] = [];
    const newLog: RadioMessage[] = [];
    const config = state.config;
    const isUnlimited = config.unlimitedPoints;
    const aiType = config.commanderType;

    if (state.time % ENEMY_CMD_TICK_RATE === 0) {
        const orangeSoldiers = state.soldiers.filter(s => s.team === Team.ORANGE && s.hp > 0);
        const blueSoldiers = state.soldiers.filter(s => s.team === Team.BLUE && s.hp > 0);
        
        const blueVehicles = state.vehicles.filter(v => v.team === Team.BLUE && v.hp > 0 && v.state !== VehicleState.WRECKED);
        const orangeVehicles = state.vehicles.filter(v => v.team === Team.ORANGE && v.hp > 0 && v.state !== VehicleState.WRECKED);
        
        const blueStrength = blueSoldiers.length + (blueVehicles.length * 5);
        const orangeStrength = orangeSoldiers.length + (orangeVehicles.length * 5);
        const forceRatio = blueStrength / Math.max(1, orangeStrength); 

        const blueBase = state.flags.find(f => f.team === Team.BLUE)?.homePosition || { x: 5, y: state.map.height / 2 };

        const mySquads = state.squads.filter(s => s.team === Team.ORANGE);
        const totalSpots = mySquads.reduce((acc, s) => acc + s.knownEnemies.length, 0);
        const isBlind = totalSpots < 2 && !state.config.fogOfWar; 

        const activeUAVs = orangeVehicles.filter(v => v.type === VehicleType.UAV).length;

        const canAfford = (cost: number) => isUnlimited || newPoints >= cost;
        const spend = (cost: number) => { if (!isUnlimited) newPoints -= cost; };

        let actionTaken = false;

        const SURPLUS_THRESHOLD = aiType === CommanderType.KAMIKAZE ? 50 : 75; 
        const PANIC_THRESHOLD = 1.05; 

        if (!actionTaken && isBlind && activeUAVs === 0 && canAfford(COST_UAV)) {
            newVehicles.push({
                id: `uav-enemy-${Date.now()}`, type: VehicleType.UAV, team: Team.ORANGE,
                position: { x: blueBase.x, y: blueBase.y }, rotation: 0, 
                targetPos: { x: blueBase.x, y: blueBase.y }, state: VehicleState.ACTION, stateTimer: UAV_DURATION, hp: 100, maxHp: 100
            });
            spend(COST_UAV);
            newLog.push({id: `ecmd-${Date.now()}`, senderId: 'INTEL', content: 'Scanning sector...', timestamp: Date.now(), type: 'alert'});
            actionTaken = true;
        }

        if (!actionTaken && forceRatio > PANIC_THRESHOLD) {
             if (canAfford(COST_JEEP)) {
                 const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.JEEP);
                 newVehicles.push({
                    id: `jeep-enemy-panic-${Date.now()}`, type: VehicleType.JEEP, team: Team.ORANGE,
                    position: spawnPos, rotation: Math.PI, targetPos: blueBase,
                    state: VehicleState.INBOUND, stateTimer: 0, hp: 300, maxHp: 300,
                    payload: { type: 'SQUAD', count: 4 }
                });
                spend(COST_JEEP);
                actionTaken = true;
             } 
             else if (canAfford(COST_REINFORCE)) {
                 const zone = state.spawnZones.find(z => z.team === Team.ORANGE);
                 if (zone) {
                    const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.HELICOPTER);
                    newVehicles.push({
                        id: `heli-enemy-panic-${Date.now()}`, type: VehicleType.HELICOPTER, team: Team.ORANGE,
                        position: spawnPos, rotation: Math.PI, targetPos: { x: zone.x + zone.w/2, y: zone.y + zone.h/2 },
                        state: VehicleState.INBOUND, stateTimer: 0, hp: 500, maxHp: 500,
                        payload: { type: 'SQUAD', count: 4 }
                    });
                    spend(COST_REINFORCE);
                    actionTaken = true;
                 }
             }
        }

        const playerTanks = blueVehicles.filter(v => v.type === VehicleType.TANK).length;
        if (!actionTaken && playerTanks > 0) {
             if (canAfford(COST_MISSILE)) {
                 const target = blueVehicles.find(v => v.type === VehicleType.TANK)?.position || blueBase;
                 const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.MISSILE);
                 newVehicles.push({
                    id: `missile-enemy-${Date.now()}`, type: VehicleType.MISSILE, team: Team.ORANGE,
                    position: spawnPos, rotation: Math.PI, 
                    targetPos: target, state: VehicleState.INBOUND, stateTimer: 0, hp: 1, maxHp: 1
                });
                spend(COST_MISSILE);
                newLog.push({id: `ecmd-${Date.now()}`, senderId: 'INTEL', content: 'Targeting enemy armor.', timestamp: Date.now(), type: 'alert'});
                actionTaken = true;
             } else if (canAfford(COST_TANK) && aiType === CommanderType.ARMOR) {
                 const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.TANK);
                 newVehicles.push({
                    id: `tank-enemy-${Date.now()}`, type: VehicleType.TANK, team: Team.ORANGE,
                    position: spawnPos, rotation: Math.PI, targetPos: blueBase,
                    state: VehicleState.INBOUND, stateTimer: 0, hp: TANK_HP, maxHp: TANK_HP
                });
                spend(COST_TANK);
                actionTaken = true;
             }
        }

        const spendingCap = aiType === CommanderType.ARMOR ? COST_TANK : SURPLUS_THRESHOLD;
        
        if (!actionTaken && (newPoints >= spendingCap || isUnlimited)) {
             let bought = false;

             if (aiType === CommanderType.ARMOR && canAfford(COST_TANK)) {
                 const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.TANK);
                 newVehicles.push({ id: `tank-enemy-${Date.now()}`, type: VehicleType.TANK, team: Team.ORANGE, position: spawnPos, rotation: Math.PI, targetPos: blueBase, state: VehicleState.INBOUND, stateTimer: 0, hp: TANK_HP, maxHp: TANK_HP });
                 spend(COST_TANK); bought = true;
             }
             else if (aiType === CommanderType.SKYNET && canAfford(COST_ATTACK_HELI)) {
                 const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.ATTACK_HELI);
                 newVehicles.push({ id: `aheli-enemy-${Date.now()}`, type: VehicleType.ATTACK_HELI, team: Team.ORANGE, position: spawnPos, rotation: Math.PI, targetPos: blueBase, state: VehicleState.INBOUND, stateTimer: ATTACK_HELI_DURATION, hp: ATTACK_HELI_HP, maxHp: ATTACK_HELI_HP });
                 spend(COST_ATTACK_HELI); bought = true;
             }
             
             if (!bought) {
                 if (canAfford(COST_JEEP)) {
                     const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.JEEP);
                     newVehicles.push({ id: `jeep-enemy-${Date.now()}`, type: VehicleType.JEEP, team: Team.ORANGE, position: spawnPos, rotation: Math.PI, targetPos: blueBase, state: VehicleState.INBOUND, stateTimer: 0, hp: 300, maxHp: 300, payload: { type: 'SQUAD', count: 4 } });
                     spend(COST_JEEP);
                 } else if (canAfford(COST_REINFORCE)) {
                     const zone = state.spawnZones.find(z => z.team === Team.ORANGE);
                     if (zone) {
                        const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.HELICOPTER);
                        newVehicles.push({ id: `heli-enemy-${Date.now()}`, type: VehicleType.HELICOPTER, team: Team.ORANGE, position: spawnPos, rotation: Math.PI, targetPos: { x: zone.x + zone.w/2, y: zone.y + zone.h/2 }, state: VehicleState.INBOUND, stateTimer: 0, hp: 500, maxHp: 500, payload: { type: 'SQUAD', count: 4 } });
                        spend(COST_REINFORCE);
                     }
                 } else if (canAfford(COST_DRONE)) {
                     const target = blueSoldiers.length > 0 ? blueSoldiers[Math.floor(Math.random() * blueSoldiers.length)].position : blueBase;
                     const spawnPos = getVehicleSpawnPoint(state, Team.ORANGE, VehicleType.DRONE);
                     newVehicles.push({ id: `drone-enemy-${Date.now()}`, type: VehicleType.DRONE, team: Team.ORANGE, position: spawnPos, rotation: Math.PI, targetPos: target, state: VehicleState.INBOUND, stateTimer: 0, hp: 30, maxHp: 30 });
                     spend(COST_DRONE);
                 }
             }
        }
    }
    return { points: newPoints, vehicles: newVehicles, radioLog: newLog };
};
