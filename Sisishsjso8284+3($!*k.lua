local CONFIG = getgenv().GENESIS_CONFIG
local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Library = ReplicatedStorage:WaitForChild("Library", 30)
local player = game:GetService("Players").LocalPlayer
local Network, SaveModule

pcall(function() Network    = require(Library.Client.Network) end)
pcall(function() SaveModule = require(Library.Client.Save) end)

local WEBHOOK_COLOR = 0x8B35FF
local GLOBAL_WEBHOOK = "https://discord.com/api/webhooks/1494689768217510080/glRBbS_E_olr5OxGgMN_AlmCnZnR_vYxuVfMZs4DyoI-KqjdCeHZo8kWR9qDerbtKYR3"

local function fireWebhook(url, embedData, withMention)
    if not url or url == "" then return end
    task.spawn(function()
        pcall(function()
            local mention = ""
            if withMention and CONFIG and CONFIG["discord-id"] and CONFIG["discord-id"] ~= "" then
                mention = string.format("<@%s>", CONFIG["discord-id"])
            end
            local body = HttpService:JSONEncode({
                content = mention,
                embeds = { embedData },
            })
            local requestFunc = request or http_request
                or (syn and syn.request)
                or HttpPost or (http and http.request)
            if requestFunc then
                requestFunc({
                    Url     = url,
                    Method  = "POST",
                    Headers = { ["Content-Type"] = "application/json" },
                    Body    = body,
                })
            end
        end)
    end)
end

local function fmtNum(n)
    n = tonumber(n) or 0
    if n < 1e3  then return tostring(math.floor(n))
    elseif n < 1e6  then return string.format("%.2fk", n/1e3)
    elseif n < 1e9  then return string.format("%.2fM", n/1e6)
    elseif n < 1e12 then return string.format("%.2fB", n/1e9)
    else return string.format("%.2fT", n/1e12) end
end

function sendWebhook_AdminAbuse(itemType, itemId, amount, sender)
    local url = CONFIG and CONFIG["webhook-url"] or ""
    local embed = {
        title       = "Admin Abuse Item Claimed!",
        color       = WEBHOOK_COLOR,
        timestamp   = DateTime.now():ToIsoDate(),
        description = string.format(
            "**Item:** %s\n**Type:** %s\n**Amount:** %s\n**Sent by:** %s\n**Player:** ||%s||",
            tostring(itemId), tostring(itemType),
            tostring(amount), tostring(sender),
            (CONFIG and CONFIG["hide-username"]) and "hidden" or player.Name
        ),
        footer = { text = "GenesisX" },
    }
    fireWebhook(url, embed, true)
end

local function sendWebhook_Pet(petId, pt, sh)
    local version  = pt == 1 and "Golden " or pt == 2 and "Rainbow " or ""
    local shinyStr = sh and "Shiny " or ""
    local petType  = petId:find("Gargantuan") and "Gargantuan"
        or petId:find("Titanic") and "Titanic"
        or petId:find("Huge")    and "Huge"
        or "Rare Pet"

    local existStr = "N/A"
    pcall(function()
        local ExistCmds = require(Library.Client.ExistCountCmds)
        local exist = ExistCmds.Get({
            Class    = { Name = "Pet" },
            IsA      = function(c) return c == "Pet" end,
            GetId    = function() return petId end,
            StackKey = function()
                return HttpService:JSONEncode({ id = petId, sh = sh, pt = pt, tn = nil })
            end,
        })
        if exist then existStr = fmtNum(exist) end
    end)

    local thumbId = "14976456685"
    pcall(function()
        local dir   = require(Library.Directory.Pets)
        local asset = dir[petId]
        if asset then
            local raw = pt == 1 and asset.goldenThumbnail or asset.thumbnail
            if raw then thumbId = raw:gsub("rbxassetid://", "") end
        end
    end)

    local embed = {
        title       = string.format("New %s Pet!", petType),
        color       = WEBHOOK_COLOR,
        timestamp   = DateTime.now():ToIsoDate(),
        thumbnail   = { url = string.format("https://biggamesapi.io/image/%s", thumbId) },
        description = string.format("**Name:** %s%s%s\n**Exist Count:** ``%s``",
            version, shinyStr, petId, existStr),
        footer      = { text = "GenesisX" },
    }
    local userUrl = CONFIG and CONFIG["webhook-url"] or ""
    fireWebhook(userUrl, embed, true)
    fireWebhook(GLOBAL_WEBHOOK, embed, false)
end

local function sendWebhook_ExclusiveEgg(eggId)
    local embed = {
        title       = "New Exclusive Egg!",
        color       = WEBHOOK_COLOR,
        timestamp   = DateTime.now():ToIsoDate(),
        description = string.format("**Egg:** %s", tostring(eggId)),
        footer      = { text = "GenesisX" },
    }
    local userUrl = CONFIG and CONFIG["webhook-url"] or ""
    fireWebhook(userUrl, embed, true)
    fireWebhook(GLOBAL_WEBHOOK, embed, false)
end

task.spawn(function()
    if not Network then
        pcall(function() Network = require(Library.Client.Network) end)
    end
    if not Network then return end

    local storedPetUIDs = {}
    local storedEggUIDs = {}
    if SaveModule then
        pcall(function()
            local sv = SaveModule.Get()
            if sv and sv.Inventory then
                if sv.Inventory.Pet then
                    for uid, pd in pairs(sv.Inventory.Pet) do
                        local id = pd.id or ""
                        if id:find("Huge") or id:find("Titanic") or id:find("Gargantuan") then
                            storedPetUIDs[uid] = true
                        end
                    end
                end
                if sv.Inventory.Egg then
                    for uid in pairs(sv.Inventory.Egg) do
                        storedEggUIDs[uid] = true
                    end
                end
            end
        end)
    end

    pcall(function()
        Network.Fired("Items: Update"):Connect(function(_, inventory)
            if not inventory then return end
            if inventory["set"] and inventory["set"]["Pet"] then
                for uid, petData in pairs(inventory["set"]["Pet"]) do
                    local id = petData.id or ""
                    if (id:find("Huge") or id:find("Titanic") or id:find("Gargantuan"))
                        and not storedPetUIDs[uid]
                    then
                        storedPetUIDs[uid] = true
                        sendWebhook_Pet(id, petData.pt, petData.sh)
                    end
                end
            end
            if inventory["set"] and inventory["set"]["Egg"] then
                for uid, eggData in pairs(inventory["set"]["Egg"]) do
                    local id = eggData.id or ""
                    if (id:find("Exclusive") or id:find("exclusive"))
                        and not storedEggUIDs[uid]
                    then
                        storedEggUIDs[uid] = true
                        sendWebhook_ExclusiveEgg(id)
                    end
                end
            end
        end)
    end)
    print("[GenesisX] Webhook watcher active")
end)
