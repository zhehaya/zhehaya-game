"""Small public-information player for The Last Test v0.5. No third-party packages."""
import json
import sys


def distance(a, b):
    x, y = a[0] - b[0], a[1] - b[1]
    return max(abs(x), abs(y), abs(x + y))


def decide(request):
    if request["type"] == "objective":
        return {"objective": "wings"}
    if request.get("error"):
        return {"plan": []}
    obs, rules = request["observation"], request["rules"]
    allies = {u["id"]: u for u in obs["ownUnits"]}
    friendly = [b for b in obs["bases"] if b["side"] == obs["side"]]
    posts = [b for b in friendly if b["kind"] == "post"]
    online = [b for b in friendly if b["online"]]
    goal = next(b["at"] for b in obs["bases"]
                if b["side"] != obs["side"] and b["kind"] == "core")
    enemies = [u["at"] for u in obs["visibleEnemies"]]
    sites = [s["at"] for s in obs["sites"]]
    reserved = [u["at"] for u in allies.values()] + enemies
    energy = obs["resources"]["energy"]
    plan = []
    # Scouting parties guard the economy. Other units approach the enemy core.
    for item in request["legalOrderTemplates"]:
        uid = item["unitId"]
        unit, options = allies[uid], item["actions"]
        shots = [a for a in options if a["type"] == "attack"]
        attack = next((a for a in shots if a["at"] == goal), None)
        if not attack:
            attack = next((a for a in shots if a["at"] in enemies), None)
        if attack:
            plan.append({"unitId": uid, **attack})
            continue
        if unit["class"] == "engineer" and len(posts) < rules["maxPosts"] and energy >= rules["postCost"]:
            front = min(distance(goal, b["at"]) for b in online)
            choices = [a for a in options if a["type"] == "build" and a["at"] not in reserved
                       and distance(goal, a["at"]) <= min(5, front - 1)
                       and any(distance(a["at"], b["at"]) <= 4 for b in online)]
            if choices:
                build = min(choices, key=lambda a: distance(a["at"], goal))
                plan.append({"unitId": uid, **build})
                energy -= rules["postCost"]
                reserved.append(build["at"])
                continue
        scout = unit["class"] == "scout"
        if scout and unit["at"] in sites:
            # Watching a unit before it moves keeps it in sight for three rounds.
            tagged = {c["id"] for c in obs["contacts"] if c["until"] > obs["round"]}
            targets = [u["at"] for u in obs["visibleEnemies"] if u["id"] not in tagged]
            scan = next((a for a in options if a["type"] == "scan" and a["at"] in targets), None)
            if scan:
                plan.append({"unitId": uid, **scan})
            continue
        destinations = [s for s in sites if s not in reserved] if scout else [goal]
        choices = [a for a in options if a["type"] == "march"
                   and not any(c in reserved for c in a["path"])]
        if choices and destinations:
            move = min(choices, key=lambda a: (min(distance(a["path"][-1], d) for d in destinations),
                                               len(a["path"])))
            # Reserve each step to avoid a teammate moving onto the same intermediate cell.
            reserved.extend(move["path"])
            plan.append({"unitId": uid, **move})

    # Attacks and reinforcements take priority when the army exceeds the slot budget.
    vacant = [b for b in online if b["at"] not in reserved]
    if vacant and energy >= request["deploymentCosts"]["guard"] and len(allies) < rules["maxUnits"]:
        base = min(vacant, key=lambda b: distance(b["at"], goal))
        plan.append({"type": "deploy", "baseId": base["id"], "class": "guard"})
    priority = {"attack": 0, "deploy": 1, "build": 2, "march": 3, "scan": 4}
    plan.sort(key=lambda a: priority[a["type"]])
    return {"plan": plan[:obs["resources"]["slots"]]}


for line in sys.stdin.buffer:
    print(json.dumps(decide(json.loads(line))), flush=True)
