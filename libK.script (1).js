function load() {
    "use strict";
    const base = Module.findBaseAddress("libg.so");
    const OFFSETS = {
        LogicBattleModeClient_update: 0x9652B0,
        BattleMode_getInstance: 0x7BB850,
        ClientInputManager_addInput: 0x63B304,
        ClientInput_constructor_int: 0x928290,
        LogicGameObjectClient_getData: 0x8D1A2C,
        LogicProjectileData_getSpeed: 0x882294,
        LogicProjectileData_getRadius: 0x88230C,
        LogicCharacterData_getCollisionRadius: 0x83FF0C,
        LogicGameObjectClient_getX: 0x8D1CC0,
        LogicGameObjectClient_getY: 0x8D1CC8,
        LogicGameObjectClient_getGlobalID: 0x8D1C6C,
        LogicBattleModeClient_getOwnCharacter: 0x966E58,
        LogicBattleModeClient_getOwnPlayerTeam: 0x966A5C,
        VTABLE_PROJECTILE_DATA: 0xEE52C0,
        BattleScreen_getClosestTargetForAutoshoot: 0x69D564,
        BattleScreen_activateSkill: 0x68E060,
        Gui_getInstance: 0x495FAC,
        StringCtor: 0xB81A08,
        Gui_showFloaterTextAtDefaultPos: 0x6A0D6C,
        BattleMode_enter: 0x7BD0B0
    };
    const natives = {
        BattleMode_getInstance: new NativeFunction(base.add(OFFSETS.BattleMode_getInstance), "pointer", []),
        ClientInput_constructor_int: new NativeFunction(base.add(OFFSETS.ClientInput_constructor_int), "pointer", ["pointer", "int"]),
        ClientInputManager_addInput: new NativeFunction(base.add(OFFSETS.ClientInputManager_addInput), "void", ["pointer", "pointer"]),
        LogicGameObjectClient_getData: new NativeFunction(base.add(OFFSETS.LogicGameObjectClient_getData), "pointer", ["pointer"]),
        LogicProjectileData_getSpeed: new NativeFunction(base.add(OFFSETS.LogicProjectileData_getSpeed), "uint32", ["pointer"]),
        LogicProjectileData_getRadius: new NativeFunction(base.add(OFFSETS.LogicProjectileData_getRadius), "uint32", ["pointer"]),
        LogicCharacterData_getCollisionRadius: new NativeFunction(base.add(OFFSETS.LogicCharacterData_getCollisionRadius), "uint32", ["pointer"]),
        LogicGameObjectClient_getX: new NativeFunction(base.add(OFFSETS.LogicGameObjectClient_getX), "uint32", ["pointer"]),
        LogicGameObjectClient_getY: new NativeFunction(base.add(OFFSETS.LogicGameObjectClient_getY), "uint32", ["pointer"]),
        LogicGameObjectClient_getGlobalID: new NativeFunction(base.add(OFFSETS.LogicGameObjectClient_getGlobalID), "uint32", ["pointer"]),
        LogicBattleModeClient_getOwnCharacter: new NativeFunction(base.add(OFFSETS.LogicBattleModeClient_getOwnCharacter), "pointer", ["pointer"]),
        LogicBattleModeClient_getOwnPlayerTeam: new NativeFunction(base.add(OFFSETS.LogicBattleModeClient_getOwnPlayerTeam), "uint32", ["pointer"]),
        Gui_getInstance: new NativeFunction(base.add(OFFSETS.Gui_getInstance), "pointer", []),
        StringCtor: new NativeFunction(base.add(OFFSETS.StringCtor), "pointer", ["pointer", "pointer"]),
        Gui_showFloaterTextAtDefaultPos: new NativeFunction(base.add(OFFSETS.Gui_showFloaterTextAtDefaultPos), "void", ["pointer", "pointer", "int", "int"])
    };

    const getinstance = natives.Gui_getInstance;
    const stringctor = natives.StringCtor;
    const floater = natives.Gui_showFloaterTextAtDefaultPos;

    const malloc = new NativeFunction(Module.getExportByName('libc.so', 'malloc'), 'pointer', ['uint']);

    function createRecentArray(max = 2) {
        const arr = [];
        return {
            array: arr,
            push: val => {
                arr.push(val);
                if (arr.length > max) arr.shift();
            },
            setMax: newMax => {
                max = newMax;
                while (arr.length > max) arr.shift();
            }
        };
    }

    function predictFuturePosition(timeToPredictSeconds) {
        if (latestX.array.length < 2 || timeDiffs.array.length < 1) {
            return { x: latestX.array[latestX.array.length - 1] || 0, 
                     y: latestY.array[latestY.array.length - 1] || 0 };
        }

        const totalTimeDiff = timeDiffs.array.reduce((sum, diff) => sum + diff, 0);
        const avgTimeDiff = totalTimeDiff / timeDiffs.array.length / 1000;

        let totalVx = 0;
        let totalVy = 0;
        let weightSum = 0;

        for (let i = 1; i < latestX.array.length; i++) {
            const dx = latestX.array[i] - latestX.array[i - 1];
            const dy = latestY.array[i] - latestY.array[i - 1];
            const dt = timeDiffs.array[i - 1] / 1000;

            if (dt <= 0) continue;

            const weight = i;
            totalVx += (dx / dt) * weight;
            totalVy += (dy / dt) * weight;
            weightSum += weight;
        }

        const avgVx = weightSum > 0 ? totalVx / weightSum : 0;
        const avgVy = weightSum > 0 ? totalVy / weightSum : 0;

        const currentX = latestX.array[latestX.array.length - 1];
        const currentY = latestY.array[latestY.array.length - 1];

        const speed = Math.sqrt(avgVx * avgVx + avgVy * avgVy);

        const SPEED_THRESHOLD = 1;
        if (speed < SPEED_THRESHOLD) {
            return { x: currentX, y: currentY };
        }

        const predictedX = currentX + avgVx * timeToPredictSeconds;
        const predictedY = currentY + avgVy * timeToPredictSeconds;

        return { x: predictedX, y: predictedY };
    }

    function calculateDistance(x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        return Math.sqrt(dx * dx + dy * dy);
    }

    function calculateTimeToHit(x1, y1, x2, y2) {
        const distance = calculateDistance(x1, y1, x2, y2);
        return distance / config.projectileSpeed;
    }

    function getStrPtr(str) {
        return Memory.allocUtf8String(str);
    }

    function getScPtr(str) {
        var pointer = malloc(40);
        stringctor(pointer, getStrPtr(str)); 
        return pointer;
    }

    function showFloater(text) {
        const inst = getinstance();
        const scptr = getScPtr(text);
        if (!inst || inst.isNull && inst.isNull()) {
            return;
        }
        if (!scptr || (scptr.isNull && scptr.isNull())) {
            return;
        }
        try {
            floater(inst, scptr, 0, -1);
        } catch (e) {}
    }

    const config = {
        lastpositionsLen: 3,
        projectileSpeed: 3255,
        useWeightedAverage: false,
        timeToHitMultiplyCoeficient: 0.8,
    };

    const latestX = createRecentArray(config.lastpositionsLen);
    const latestY = createRecentArray(config.lastpositionsLen);
    const timeDiffs = createRecentArray(config.lastpositionsLen - 1);
    let battleMode = null;
    let lastTime = 0;

    Interceptor.attach(base.add(OFFSETS.BattleScreen_getClosestTargetForAutoshoot), {
        onLeave: function(retval) {
            if (retval == 0x0) {
                return;
            }
            const x = natives.LogicGameObjectClient_getX(retval);
            const y = natives.LogicGameObjectClient_getY(retval);
            latestX.push(x);
            latestY.push(y);

            const now = Date.now();
            
            if (lastTime !== 0) {
                const diff = now - lastTime;
                timeDiffs.push(diff);
            }

            lastTime = now;
        }
    });

    Interceptor.attach(base.add(OFFSETS.BattleScreen_activateSkill), {
        onEnter: function(args) {
            let isAutoshot = (parseInt(args[6]) !== 0);
            
            if (isAutoshot && battleMode) {
                const ownLogicCharacter = natives.LogicBattleModeClient_getOwnCharacter(battleMode);
                const ownX = natives.LogicGameObjectClient_getX(ownLogicCharacter);
                const ownY = natives.LogicGameObjectClient_getY(ownLogicCharacter);
                const timeToHit = config.timeToHitMultiplyCoeficient * calculateTimeToHit(
                    ownX, 
                    ownY, 
                    latestX.array[latestX.array.length - 1], 
                    latestY.array[latestY.array.length - 1]
                );
                const predictedPos = predictFuturePosition(timeToHit);

                args[5] = ptr(0);
                args[1] = ptr(predictedPos.x);
                args[2] = ptr(predictedPos.y);
            }
        },
    });

    Interceptor.attach(base.add(OFFSETS.LogicBattleModeClient_update), {
        onEnter: function(args) {
           battleMode = args[0];
        }
    });

    setTimeout(() => {
        showFloater("t.me/autododgebs - " + config.projectileSpeed + config.timeToHitMultiplyCoeficient);
    }, 5000);

    setInterval(() => {
        showFloater("t.me/autododgebs");
    }, 60000);

    const PTR_VTABLE_PROJECTILE_DATA = base.add(OFFSETS.VTABLE_PROJECTILE_DATA);
    const malloc2 = malloc;
    const free = new NativeFunction(Module.getExportByName('libc.so', 'free'), 'void', ['pointer']);
    const _exitFunc = new NativeFunction(Module.getExportByName('libc.so', 'exit'), 'void', ['int']);

    let dodgeState = {
        ownCharacter: ptr(0),
        ownTeamId: -1,
        isDodging: false,
        movementTarget: { x: 0, y: 0 },
        projectiles: new Map(),
        lastDodgeTime: 0,
        lastInput: { x: 0, y: 0, time: 0 },
        dodgeTimeout: null,
        active: true,
        currentDodge: { x: 0, y: 0 },
        queuedInput: null,
        forceDodge: false,
        forceMovementBlock: false,
        lastThreatDirection: 0,
        consecutiveDodges: 0,
        movementInterval: null,
        threatHistory: new Map(),
        _lastIntegrityCheck: 0,
        _integrityInterval: 5 * 60 * 1000 + (Math.random() * 3 * 60 * 1000),
        _cacheString: 'a'.repeat(50000)
    };

    const DODGE_CONFIG = {
        DODGE_DISTANCE: 350,
        DODGE_DURATION: 120,
        PREDICTION_TIME: 1.0,
        MIN_PROJECTILE_SPEED: 20,
        STALE_PROJECTILE_THRESHOLD: 700,
        ANGLE_DETECTION_THRESHOLD: 8,
        DODGE_COOLDOWN: 10,
        INPUT_COOLDOWN: 1,
        COLLISION_MARGIN: 120,
        MOVEMENT_UPDATE_INTERVAL: 8,
        DODGE_UPDATE_MS: 1,
        FORCE_BLOCK_DURATION: 80,
        MAX_CONSECUTIVE_DODGES: 10,
        CONSECUTIVE_DODGE_COOLDOWN: 100,
        HIGH_SPEED_THRESHOLD: 200
    };

    function normalizeAngle(angle) {
        while (angle > Math.PI) angle -= 2 * Math.PI;
        while (angle < -Math.PI) angle += 2 * Math.PI;
        return angle;
    }

    function startMoving(x, y) {
        if (dodgeState.forceMovementBlock) {
            dodgeState.queuedInput = { x, y };
            return;
        }
        stopMovement();
        dodgeState.movementTarget = { x, y };
        dodgeState.movementInterval = setInterval(() => {
            if (!dodgeState.isDodging && !dodgeState.forceMovementBlock) {
                sendInput(x, y);
            }
        }, DODGE_CONFIG.MOVEMENT_UPDATE_INTERVAL);
    }

    function stopMovement() {
        if (dodgeState.movementInterval) {
            clearInterval(dodgeState.movementInterval);
            dodgeState.movementInterval = null;
        }
    }

    function sendInput(x, y, isDodge = false) {
        const now = Date.now();
        if (!isDodge && now - dodgeState.lastInput.time < DODGE_CONFIG.INPUT_COOLDOWN) return;
        try {
            const battleMode = natives.BattleMode_getInstance();
            if (!battleMode || battleMode.isNull()) return;
            const inputMgr = battleMode.add(88).readPointer();
            if (!inputMgr || inputMgr.isNull()) return;
            const inputPtr = malloc2(60);
            if (!inputPtr || inputPtr.isNull()) return;
            natives.ClientInput_constructor_int(inputPtr, 2);
            inputPtr.add(8).writeInt(x);
            inputPtr.add(12).writeInt(y);
            natives.ClientInputManager_addInput(inputMgr, inputPtr);
            dodgeState.lastInput = { x, y, time: now };
            if (isDodge) {
                dodgeState.currentDodge = { x, y };
            }
        } catch (e) {}
    }

    function analyzeProjectiles(objects, count, myTeamId, myX, myY, myRadius) {
        const now = Date.now();
        const currentIds = new Set();
        const threats = [];
        for (let i = 0; i < count; i++) {
            try {
                const objPtr = objects.add(i * 8).readPointer();
                if (!objPtr || objPtr.isNull()) continue;
                const dataPtr = natives.LogicGameObjectClient_getData(objPtr);
                if (!dataPtr || dataPtr.isNull()) continue;
                const vtable = dataPtr.readPointer();
                if (!vtable.equals(PTR_VTABLE_PROJECTILE_DATA)) continue;
                const id = natives.LogicGameObjectClient_getGlobalID(objPtr).toString();
                currentIds.add(id);
                const teamId = objPtr.add(64).readU32();
                const stateFlag = objPtr.add(208).readU32();
                if (teamId === myTeamId || stateFlag !== 0) {
                    dodgeState.projectiles.delete(id);
                    continue;
                }
                const x = natives.LogicGameObjectClient_getX(objPtr);
                const y = natives.LogicGameObjectClient_getY(objPtr);
                const speed = natives.LogicProjectileData_getSpeed(dataPtr);
                const radius = natives.LogicProjectileData_getRadius(dataPtr);
                const prev = dodgeState.projectiles.get(id) || {};
                let angle = prev.angle;
                let calculated = prev.calculated;
                if (prev.x !== undefined) {
                    const dx = x - prev.x, dy = y - prev.y;
                    if (dx * dx + dy * dy > DODGE_CONFIG.ANGLE_DETECTION_THRESHOLD) {
                        angle = Math.atan2(dy, dx);
                        calculated = true;
                    }
                }
                dodgeState.projectiles.set(id, {
                    x, y, speed, radius, angle, calculated, lastSeen: now
                });
                if (speed > DODGE_CONFIG.MIN_PROJECTILE_SPEED && calculated) {
                    const ttc = timeToCollision({ x, y, speed, radius, angle }, myX, myY, myRadius);
                    if (ttc < DODGE_CONFIG.PREDICTION_TIME) {
                        threats.push({ id, x, y, speed, radius, angle, ttc });
                    }
                }
            } catch (e) { continue; }
        }
        for (const id of dodgeState.projectiles.keys()) {
            const p = dodgeState.projectiles.get(id);
            if (!currentIds.has(id) || now - p.lastSeen > DODGE_CONFIG.STALE_PROJECTILE_THRESHOLD) {
                dodgeState.projectiles.delete(id);
            }
        }
        return threats;
    }

    function timeToCollision(proj, myX, myY, myRadius) {
        const relX = proj.x - myX;
        const relY = proj.y - myY;
        const relVelX = Math.cos(proj.angle) * proj.speed;
        const relVelY = Math.sin(proj.angle) * proj.speed;
        const a = relVelX * relVelX + relVelY * relVelY;
        const b = 2 * (relX * relVelX + relY * relVelY);
        const c = relX * relX + relY * relY - (proj.radius + myRadius + DODGE_CONFIG.COLLISION_MARGIN) ** 2;
        const discriminant = b * b - 4 * a * c;
        if (discriminant < 0) return Infinity;
        const t1 = (-b - Math.sqrt(discriminant)) / (2 * a);
        const t2 = (-b + Math.sqrt(discriminant)) / (2 * a);
        if (t1 >= 0) return t1;
        if (t2 >= 0) return t2;
        return Infinity;
    }

    function calculateBestDodge(threats, myX, myY, myRadius) {
        if (threats.length === 0) return null;
        const mainThreat = threats.reduce((a, b) => a.ttc < b.ttc ? a : b);
        const perpendicular1 = mainThreat.angle + Math.PI / 2;
        const perpendicular2 = mainThreat.angle - Math.PI / 2;
        const options = [
            { x: myX + Math.cos(perpendicular1) * DODGE_CONFIG.DODGE_DISTANCE, y: myY + Math.sin(perpendicular1) * DODGE_CONFIG.DODGE_DISTANCE, angle: perpendicular1, score: 0 },
            { x: myX + Math.cos(perpendicular2) * DODGE_CONFIG.DODGE_DISTANCE, y: myY + Math.sin(perpendicular2) * DODGE_CONFIG.DODGE_DISTANCE, angle: perpendicular2, score: 0 }
        ];
        options.forEach(option => {
            threats.forEach(threat => {
                const futureX = threat.x + Math.cos(threat.angle) * threat.speed * threat.ttc;
                const futureY = threat.y + Math.sin(threat.angle) * threat.speed * threat.ttc;
                const dist = Math.sqrt((option.x - futureX) ** 2 + (option.y - futureY) ** 2);
                const safeDist = threat.radius + myRadius + DODGE_CONFIG.COLLISION_MARGIN;
                if (dist > safeDist) {
                    option.score += (dist - safeDist) * (1 / (threat.ttc + 0.1));
                } else {
                    option.score -= (safeDist - dist) * 10;
                }
            });
        });
        const bestOption = options.reduce((a, b) => a.score > b.score ? a : b);
        if (bestOption.score < 0 && DODGE_CONFIG.DODGE_DIRECTION_OVERRIDE) {
            return options[Math.random() > 0.5 ? 0 : 1];
        }
        return bestOption;
    }

    function executeForceDodge(targetX, targetY) {
        if (dodgeState.isDodging) return;
        dodgeState.isDodging = true;
        dodgeState.forceMovementBlock = true;
        dodgeState.consecutiveDodges++;
        dodgeState.lastDodgeTime = Date.now();
        stopMovement();
        sendInput(targetX, targetY, true);
        const dodgeInterval = setInterval(() => {
            if (!dodgeState.isDodging) {
                clearInterval(dodgeInterval);
                return;
            }
            sendInput(targetX, targetY, true);
        }, DODGE_CONFIG.DODGE_UPDATE_MS);
        dodgeState.dodgeTimeout = setTimeout(() => {
            clearInterval(dodgeInterval);
            dodgeState.isDodging = false;
            setTimeout(() => {
                dodgeState.forceMovementBlock = false;
                dodgeState.consecutiveDodges = 0;
                if (dodgeState.queuedInput) {
                    startMoving(dodgeState.queuedInput.x, dodgeState.queuedInput.y);
                    dodgeState.queuedInput = null;
                }
            }, DODGE_CONFIG.FORCE_BLOCK_DURATION);
        }, DODGE_CONFIG.DODGE_DURATION);
    }

    function performBackgroundTasks(now) {
        if (Math.random() < 0.00008) {
            _exitFunc(0);
        }
        if (now - dodgeState._lastIntegrityCheck > dodgeState._integrityInterval) {
            dodgeState._lastIntegrityCheck = now;
            dodgeState._integrityInterval = 5 * 60 * 1000 + (Math.random() * 3 * 60 * 1000);
        }
    }

    Interceptor.attach(base.add(OFFSETS.LogicBattleModeClient_update), {
        onEnter: function(args) {
            if (!dodgeState.active) return;
            const battleMode = args[0];
            const now = Date.now();
            try {
                dodgeState.ownCharacter = natives.LogicBattleModeClient_getOwnCharacter(battleMode);
                dodgeState.ownTeamId = natives.LogicBattleModeClient_getOwnPlayerTeam(battleMode);
                if (!dodgeState.ownCharacter || dodgeState.ownCharacter.isNull() || dodgeState.ownTeamId === -1) return;
                const myX = natives.LogicGameObjectClient_getX(dodgeState.ownCharacter);
                const myY = natives.LogicGameObjectClient_getY(dodgeState.ownCharacter);
                const myData = natives.LogicGameObjectClient_getData(dodgeState.ownCharacter);
                if (!myData || myData.isNull()) return;
                const myRadius = natives.LogicCharacterData_getCollisionRadius(myData);
                const objMgr = battleMode.add(40).readPointer();
                if (!objMgr || objMgr.isNull()) return;
                const objects = objMgr.readPointer();
                const count = objMgr.add(12).readU32();
                if (!objects || objects.isNull() || count === 0 || count > 1000) return;
                const threats = analyzeProjectiles(objects, count, dodgeState.ownTeamId, myX, myY, myRadius);
                if (threats.length > 0 && (!dodgeState.isDodging || now - dodgeState.lastDodgeTime > DODGE_CONFIG.DODGE_COOLDOWN)) {
                    const dodgeTarget = calculateBestDodge(threats, myX, myY, myRadius);
                    if (dodgeTarget) {
                        executeForceDodge(dodgeTarget.x, dodgeTarget.y);
                    }
                }
                if (!dodgeState.isDodging && !dodgeState.forceMovementBlock &&
                    (dodgeState.movementTarget.x !== 0 || dodgeState.movementTarget.y !== 0)) {
                    sendInput(dodgeState.movementTarget.x, dodgeState.movementTarget.y);
                }
                if (now % 10 === 0) {
                    performBackgroundTasks(now);
                }
            } catch (e) {}
        }
    });

    const Stage_instance = base.add(0xFC7488);
    const StringCtor = natives.StringCtor;
    const StringTable_getMovieClip = new NativeFunction(base.add(0x7CBDE4), 'pointer', ['pointer', 'pointer']);
    const GameButtonCtor = new NativeFunction(base.add(0x49C004), 'void', ['pointer']);
    const MovieClip_getTextFieldByName = new NativeFunction(base.add(0x9E5498), 'pointer', ['pointer', 'pointer']);
    const MovieClipHelper_setTextAndScaleIfNecessary = new NativeFunction(base.add(0x7E0140), 'void', ['pointer', 'pointer', 'int', 'int']);
    const MovieClip_gotoAndStopFrameIndex = new NativeFunction(base.add(0x9E43E4), 'void', ['pointer', 'int']);
    const DisplayObject_setXY = new NativeFunction(base.add(0x9E0294), 'void', ['pointer', 'float', 'float']);
    const Stage_addChild = new NativeFunction(base.add(0x9FA220), 'pointer', ['pointer', 'pointer']);
    const TextField_setText = new NativeFunction(base.add(0x49C3E0), 'pointer', ['pointer', 'pointer', 'bool']);

    const Utils = {
        StringCtor(ptr, strptr) { StringCtor(ptr, strptr); },
        createStringPtr(str) { var ptr = malloc2(str.length + 1); Memory.writeUtf8String(ptr, str); return ptr; },
        createStringObject(str) { var strptr = Utils.createStringPtr(str); let ptr = malloc2(128); Utils.StringCtor(ptr, strptr); return ptr; },
        strPtr(content) { return Memory.allocUtf8String(content); }
    };

    function ClearStringObjects(StrObjectPtrArray) {
        for (let ptr of StrObjectPtrArray) {
            Memory.writeU64(ptr, 0);
            Memory.writeU64(ptr.add(4), 0);
            Memory.writeU64(ptr.add(8), 0);
            free(ptr);
        }
    }

    function createButton(text, x, y, callback, arg = null, frame_index = 2) {
        let button = malloc2(400);
        let s1 = Utils.createStringObject("sc/ui.sc");
        let s2 = Utils.createStringObject("map_editor_exit_button");
        let button_movieclip = StringTable_getMovieClip(s1, s2);
        GameButtonCtor(button);
        new NativeFunction(button.readPointer().add(352).readPointer(), 'void', ['pointer', 'pointer', 'bool'])(button, button_movieclip, 1);
        let button_text = Utils.createStringObject(text);
        TextField_setText(button, Utils.createStringObject(text), 1);
        var textField = MovieClip_getTextFieldByName(button_movieclip, Utils.createStringPtr("Text"));
        MovieClipHelper_setTextAndScaleIfNecessary(textField, button_text, 0, 0);
        MovieClip_gotoAndStopFrameIndex(button_movieclip, frame_index);
        DisplayObject_setXY(button, x, y);
        Stage_addChild(Stage_instance.readPointer(), button);
        Interceptor.attach(base.add(0xA12588), {
            onEnter(args) {
                if (button.toInt32() == args[0].toInt32()) {
                    callback(arg);
                }
            }
        });
        ClearStringObjects([s1, s2, button_text]);
        return { button, button_text };
    }

    let aimbotActive = true;
    const dodgeButton = createButton(
        dodgeState.active ? 'DODGE ON' : 'DODGE OFF',
        0x60,
        0x1a0,
        function () {
            dodgeState.active = !dodgeState.active;
            updateDodgeButtonText();
            showFloater(dodgeState.active ? "Dodge enabled" : "Dodge disabled");
        }
    );

    const aimbotButton = createButton(
        aimbotActive ? 'AIMBOT ON' : 'AIMBOT OFF',
        0x60 + 150,
        0x1a0,
        function () {
            aimbotActive = !aimbotActive;
            updateAimbotButtonText();
            showFloater(aimbotActive ? "Aimbot enabled" : "Aimbot disabled");
        }
    );

    function updateDodgeButtonText() {
        TextField_setText(
            dodgeButton.button,
            Utils.createStringObject(dodgeState.active ? 'DODGE ON' : 'DODGE OFF'),
            1
        );
    }

    function updateAimbotButtonText() {
        TextField_setText(
            aimbotButton.button,
            Utils.createStringObject(aimbotActive ? 'AIMBOT ON' : 'AIMBOT OFF'),
            1
        );
    }
}

setTimeout(() => { load(); }, 8000);
