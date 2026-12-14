// Curated route order is independent of the source guide’s geographic order.
export const limgrave = {
  "key": "elden-ring",
  "slug": "limgrave",
  "game": "Elden Ring",
  "title": "Limgrave",
  "region": "The Lands Between",
  "subtitle": "Find Torrent, call spirits and ride to Stormveil. Take the long way for a new flask, a tailor or a little help with Margit.",
  "heading": "Road to Stormveil",
  "tripsTitle": "Side trips",
  "tripsIntro": "Optional side trips",
  "intro": "Start at the church, then ride out of Gatefront with Torrent and the Whetstone Knife. Already have both? Return to Elleh at night for the bell, or choose a side trip below.",
  "closingScene": 5,
  "stops": [
    {
      "id": "w1",
      "sourceTitle": "First Steps in West Limgrave",
      "room": "The First Step",
      "title": "Find the Church of Elleh",
      "copy": "Step out of the Stranded Graveyard lift and activate **The First Step** Site of Grace. Look north for a ruined church with a broken bell tower. The mounted knight patrolling the road is the Tree Sentinel. Give him a wide berth.\nSlip past him on the grass, then head into the **Church of Elleh**. Touch the grace inside and collect the **Smithing Stone [1]** from the anvil.\nSpeak to **Merchant Kalé** by the fire. His **Crafting Kit** costs 300 runes and unlocks item crafting. Short on runes? You’ll come back for the bell once you have a mount.",
      "next": "Leave the church and follow the road northeast through the trees.",
      "help": [
        "The knight keeps following me",
        "Run off the road and put the hillside between you and the knight. Rest once the enemy loses interest, or approach the church in a wider arc."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-mount-torrent-spirit-springs/",
      "scene": 0,
      "portrait": 10,
      "objects": [
        19
      ],
      "pins": [
        {
          "name": "First Step",
          "hint": "Activate the grace at the top of the lift. Face north and look for the ruined church.",
          "x": 236,
          "y": 159
        },
        {
          "name": "Hillside",
          "hint": "Keep to the grass and watch the mounted patrol. You can get to the church without fighting.",
          "x": 130,
          "y": 112
        },
        {
          "name": "Elleh",
          "hint": "Rest at the grace inside the ruins. The road through the woods continues northeast.",
          "x": 182,
          "y": 48
        }
      ],
      "path": "M236 159Q120 166 130 112L182 48",
      "floor": "<path d=\"M213 179L199 90L185 28\"/><text x=\"245\" y=\"92\">ROAD</text>",
      "marker": "1"
    },
    {
      "id": "w3",
      "sourceTitle": "Gatefront and Agheel Lake",
      "room": "Gatefront Ruins",
      "title": "Get Torrent and the Whetstone Knife",
      "copy": "Follow the woodland road until you see the soldiers’ camp beneath a huge gate. Skirt the west side of the camp and rest at the **Gatefront** Site of Grace. Accept Melina’s accord to unlock leveling and receive the **Spectral Steed Whistle** for Torrent.\nTurn back toward the camp. Pick up the **West Limgrave map** at the foot of the tall stone pillar on the road.\nBefore you leave, look for stone stairs leading underground in the **southern part of the ruins**. Go down, open the door and loot the chest for the **Whetstone Knife** and **Ash of War: Storm Stomp**.\nThe knife unlocks the **Ashes of War** menu at Sites of Grace. Rest at Gatefront to try Storm Stomp on a compatible armament.",
      "next": "With the whistle and the knife in your inventory, travel back to the Church of Elleh at night.",
      "help": [
        "Melina didn’t appear",
        "Make sure you actually rested. If you rushed straight here, activate more outdoor graces, including The First Step and the church, then rest at Gatefront again."
      ],
      "ref": "https://www.shacknews.com/article/140618/change-ashes-of-war-site-of-grace-elden-ring",
      "scene": 1,
      "portrait": 11,
      "compare": [28, 29],
      "objects": [
        20,
        21
      ],
      "pins": [
        {
          "name": "Church",
          "hint": "Leave the ruins to the northeast. Follow the woodland road until the camp comes into view.",
          "x": 76,
          "y": 156
        },
        {
          "name": "Gatefront",
          "hint": "Skirt the west side of the camp. Rest at the grace beside the gate and accept Melina’s accord for Torrent.",
          "ref": "https://www.pcgamer.com/elden-ring-mount-torrent-spirit-springs/",
          "x": 143,
          "y": 51
        },
        {
          "name": "Map pillar",
          "hint": "Turn back down the road into camp. Collect the map fragment at the base of the stone pillar.",
          "ref": "https://www.pcgamer.com/elden-ring-map-fragments-locations/",
          "x": 248,
          "y": 92
        },
        {
          "name": "Cellar",
          "hint": "Find the stairs in the southern ruins. Behind the door at the bottom, the chest holds the Whetstone Knife and Storm Stomp.",
          "x": 217,
          "y": 162
        }
      ],
      "path": "M76 156Q76 54 143 51L248 92Q255 132 217 162",
      "floor": "<path d=\"M105 24H182M105 29H182M167 82V136H191M300 79H325V174H281M271 133H291M271 138H291M271 143H291M271 148H291\"/><text x=\"289\" y=\"48\">NORTH ↑</text><text x=\"281\" y=\"164\">STAIRS</text>",
      "marker": "2"
    },
    {
      "id": "night",
      "room": "Elleh at night",
      "title": "Come back for the Spirit Calling Bell",
      "copy": "With the whistle in your inventory, travel back to **Church of Elleh**. If the sun is still up, rest and pass time until nightfall.\nLook for a blue figure sitting on the broken wall. Speak with **Renna** and tell her you can call the spectral steed. She gives you the **Spirit Calling Bell** and **Lone Wolf Ashes**. The bell works automatically when you use an eligible spirit ash.",
      "next": "Return to Gatefront for the road north. If you’d rather explore, start one of the side trips.",
      "help": [
        "Renna is missing",
        "Confirm you have the whistle, then travel away and back at night. If you’ve progressed beyond this meeting, visit the Twin Maiden Husks at Roundtable Hold to buy the bell and ashes."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-spirit-calling-bell-location/",
      "scene": 2,
      "portrait": 12,
      "objects": [
        22
      ],
      "pins": [
        {
          "name": "Whistle",
          "hint": "Check your inventory for the Spectral Steed Whistle before making the return trip.",
          "x": 61,
          "y": 103
        },
        {
          "name": "Nightfall",
          "hint": "Pass time until night. Fast travel back to the Church of Elleh.",
          "x": 191,
          "y": 103
        },
        {
          "name": "Renna",
          "hint": "Look along the broken wall. Tell the seated witch you can call Torrent.",
          "x": 319,
          "y": 103
        }
      ],
      "path": "M61 103H319",
      "floor": "<path d=\"M64 152H314\"/><text x=\"190\" y=\"177\">RETURN AT NIGHT</text>",
      "marker": "3",
      "prerequisite": {"href":"#w3","text":"Need Torrent? Start at Gatefront →"},
      "links": [{"href":"#side-trips","text":"All side trips"},{"href":"#w5","text":"Ride to Stormhill →"}]
    },
    {
      "id": "w5",
      "sourceTitle": "Stormhill Exploration",
      "room": "Stormhill",
      "title": "Ride through Stormgate",
      "copy": "Start at Gatefront and ride through the arch into **Stormgate**. A troll drops onto the road ahead. Stay on Torrent and keep moving past the archers rather than stopping under the arch.\nFollow the uphill road. Take the **Golden Seed** from the base of the little glowing tree beside the road. At the **Stormhill Shack** grace, choose Flasks to spend it on an extra flask charge if you have enough seeds.\nSpeak with **Roderika** inside until she gives you the **Spirit Jellyfish Ashes**. If she has already moved on, talk to her at Roundtable Hold.",
      "next": "Follow the main road northwest toward the castle and the tunnel guarded by soldiers.",
      "help": [
        "The archers keep knocking me down",
        "Approach on horseback from the grace, keep your speed through the arch and move to one side as the troll lands. You can leave the camp intact."
      ],
      "ref": "https://www.powerpyx.com/elden-ring-all-golden-seed-locations/",
      "scene": 3,
      "portrait": 13,
      "objects": [
        23
      ],
      "pins": [
        {
          "name": "Stormgate",
          "hint": "Ride straight through the arch. Keep moving when the troll lands.",
          "x": 290,
          "y": 155
        },
        {
          "name": "Golden tree",
          "hint": "Look for the luminous sapling beside the uphill road. Pick up the seed underneath.",
          "x": 178,
          "y": 112
        },
        {
          "name": "Shack",
          "hint": "Stop at the grace. Check inside the shelter for Roderika.",
          "x": 132,
          "y": 48
        }
      ],
      "path": "M290 155Q190 181 178 112L132 48",
      "floor": "<path d=\"M41 94H111M40 101H111M220 75H331M220 82H331\"/><text x=\"270\" y=\"57\">UPHILL</text>",
      "marker": "4"
    },
    {
      "id": "margit",
      "room": "Castleward Tunnel",
      "title": "Get past Margit",
      "copy": "Follow the castle road past the barricades into **Castleward Tunnel**. Rest at the grace before the fog and spend any spare runes. For help, look for **Sorcerer Rogier’s** gold summon sign near the entrance.\nKeep enough stamina to get clear after each opening. If you need another healing option, the church in east Limgrave has a special flask.\nOnce Margit falls, touch the new grace and climb toward the **Stormveil Main Gate**.",
      "next": "The next decision is whether to enter through the gate or take Gostoc’s cliffside path.",
      "help": [
        "I’m barely damaging him",
        "Warp back to the Church of Elleh and check your weapon upgrades. Try the east road side trip for another flask, then return to Castleward Tunnel."
      ],
      "ref": "https://gameinformer.com/guide/2022/02/25/how-to-beat-margit-the-fell-omen-elden-ring-boss-guide",
      "scene": 4,
      "portrait": 14,
      "objects": [],
      "pins": [
        {
          "name": "Tunnel",
          "hint": "Follow the castle road past the barricade. Rest inside Castleward Tunnel.",
          "x": 313,
          "y": 157
        },
        {
          "name": "Fog gate",
          "hint": "Look beside the entrance for Rogier’s gold summon sign if you want help.",
          "x": 192,
          "y": 103
        },
        {
          "name": "Main gate",
          "hint": "Once Margit falls, rest at the grace and follow the castle approach.",
          "x": 76,
          "y": 53
        }
      ],
      "path": "M313 157L192 103L76 53",
      "floor": "<path d=\"M155 42L135 87M248 113L220 170\"/><text x=\"82\" y=\"102\">CASTLE</text>",
      "marker": "5",
      "finish": true,
      "links": [{"href":"#w4","text":"Get help from Patches"},{"href":"../stormveil-castle/","text":"Stormveil Castle →"}]
    },
    {
      "id": "boc",
      "room": "Find Boc",
      "title": "Find the voice in the bushes",
      "copy": "Start at **Agheel Lake North** grace, southeast of Gatefront Ruins. Follow the road south toward the clump of small trees. Slow down when you hear someone calling.\nRoll into the odd talking bush to break the disguise. Speak with **Boc** several times, until he tells you about going back to the cave.",
      "next": "Travel to the Church of Elleh. Head west and use the slope toward the beach instead of dropping off the cliffs.",
      "help": [
        "I can hear him but can’t see him",
        "Stop moving along the road. Walk toward the voice and roll through the nearby small trees. Avoid swinging once Boc is visible."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-boc-quest/",
      "scene": 6,
      "portrait": 15,
      "objects": [],
      "pins": [
        {
          "name": "Lake North",
          "hint": "Ride southeast from Gatefront to Agheel Lake North.",
          "x": 91,
          "y": 51
        },
        {
          "name": "Voice",
          "hint": "Follow the road south. Slow down when someone calls out. Look in the nearby shrubs.",
          "x": 183,
          "y": 119
        },
        {
          "name": "Boc",
          "hint": "Roll into the talking bush. Listen until Boc mentions going back to the cave.",
          "x": 287,
          "y": 160
        }
      ],
      "path": "M91 51L183 119L287 160",
      "floor": "<path d=\"M290 33Q261 94 351 107\"/><text x=\"316\" y=\"64\">LAKE</text>",
      "marker": "A1",
      "group": "Side trips"
    },
    {
      "id": "w2",
      "sourceTitle": "Coastal Cave and the Offshore Path",
      "room": "Coastal Cave",
      "title": "Bring Boc his needle",
      "copy": "If you haven’t heard Boc’s voice yet, find him near **Agheel Lake North** first. From the Church of Elleh, take the slope down to the western beach.\nFollow the beach south and look for **Coastal Cave** in the cliff face. Activate the grace inside and speak to Boc nearby. Bring a torch or lantern into the darkness.\nWork down to the **Demi-Human Chiefs**. Try to draw the nearer group toward the entrance before going deeper. Defeat both chiefs to receive the Tailoring Tools and Sewing Needle.\nTurn back to the entrance grace and offer Boc the ordinary **Sewing Needle**. You keep the tools.",
      "next": "Return to Gatefront when you’re ready for the main road. The far tunnel past the chiefs leads to the island instead.",
      "help": [
        "I already beat the chiefs",
        "Check your key items for the Sewing Needle. If Boc is still disguised, free him near Agheel Lake North, finish the conversation and return to the cave."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-dungeons-locations-guide/",
      "scene": 7,
      "portrait": 16,
      "objects": [
        24
      ],
      "expandItems": true,
      "pins": [
        {
          "name": "Beach",
          "hint": "From the church, find the slope to the west leading down to the shore. Follow the beach south.",
          "x": 90,
          "y": 51
        },
        {
          "name": "Cave",
          "hint": "Search the cliff face for the cave. Activate the grace and check on Boc.",
          "x": 107,
          "y": 154
        },
        {
          "name": "Chiefs",
          "hint": "After the two chiefs, return to the entrance with the Sewing Needle. The passage ahead leads to the island.",
          "x": 274,
          "y": 108
        }
      ],
      "path": "M90 51L107 154L274 108M258 139Q195 189 134 167",
      "floor": "<path d=\"M46 27Q85 50 51 179\"/><text x=\"213\" y=\"188\">RETURN</text>",
      "marker": "A2",
      "prerequisite": {"href":"#boc","text":"Find Boc before entering the cave →"},
      "returnToRoad": true
    },
    {
      "id": "w6",
      "sourceTitle": "The Wilds of East Limgrave",
      "room": "Third Church",
      "title": "Take the east road to the church",
      "copy": "From Agheel Lake North, follow the road east across the bridge and continue toward Mistwood. At the fork, take the northeastern road to the **Third Church of Marika**.\nTake the **Flask of Wondrous Physick** and the **Crimson Crystal Tear** from the basin. Look at the foot of the statue for a Sacred Tear.\nRest at the grace. Choose Mix Wondrous Physick and add the Crimson Crystal Tear. Under Flasks, use the Sacred Tear to improve your regular flasks.",
      "next": "For the eastern map, ride south from the church along the forest road.",
      "help": [
        "I’m at a different church",
        "Check the name of the grace. The Third Church is on the northeast edge of Mistwood, north of the forest road. Return to the fork if you reached the minor Erdtree."
      ],
      "ref": "https://eldenring.exputer.com/locations/third-church-of-marika",
      "scene": 8,
      "portrait": 17,
      "objects": [],
      "compare": [
        25,
        26
      ],
      "pins": [
        {
          "name": "Bridge",
          "hint": "From Agheel Lake North cross the road bridge to the east.",
          "x": 58,
          "y": 152
        },
        {
          "name": "Fork",
          "hint": "Stay on the road leading northeast toward the northern edge of Mistwood.",
          "x": 183,
          "y": 118
        },
        {
          "name": "Third Church",
          "hint": "Search the basin and the foot of the statue. Mix the Crimson Crystal Tear at a grace.",
          "x": 314,
          "y": 52
        }
      ],
      "path": "M58 152L183 118L314 52",
      "floor": "<path d=\"M90 28L150 186M97 26L157 184M183 118L274 188\"/><text x=\"283\" y=\"140\">MISTWOOD</text>",
      "marker": "B",
      "returnToRoad": true
    },
    {
      "id": "w4",
      "sourceTitle": "Ravines and Southern Waters",
      "room": "Murkwater Cave",
      "title": "Find the cave and spare Patches",
      "copy": "From the north end of Agheel Lake, follow the shallow river north beneath the bridge. Expect an invasion by **Bloody Finger Nerijus**. Keep your distance until Yura can help, then finish the fight.\nLook for **Murkwater Cave** in the western bank. Inside, watch for tripwires with bells. In the boss chamber, open the chest to trigger Patches’ ambush.\nWhen Patches begs for mercy, stop attacking. Accept his surrender. Return after resting to browse his shop. If you want help with the castle boss, buy **Margit’s Shackle** for 5,000 runes. Use it during Margit’s first phase to pin him briefly.",
      "next": "Return to Gatefront and ride uphill, or travel straight to Castleward Tunnel if you’ve already reached it.",
      "help": [
        "The cave entrance is sealed",
        "Finish the invasion in the ravine first. Once the fight ends, check the western cliff wall again."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-patches-chest-boss/",
      "scene": 9,
      "portrait": 18,
      "objects": [
        27
      ],
      "expandItems": true,
      "pins": [
        {
          "name": "Lake",
          "hint": "Follow the stream north from the top of Agheel Lake. Stay at water level.",
          "x": 208,
          "y": 161
        },
        {
          "name": "Invasion",
          "hint": "Continue under the bridge and deal with the invader. Watch for Yura coming to help.",
          "x": 202,
          "y": 104
        },
        {
          "name": "Cave",
          "hint": "Look on the west bank for the entrance. Stop attacking as soon as Patches surrenders.",
          "x": 146,
          "y": 45
        }
      ],
      "path": "M208 161L202 104L146 45",
      "floor": "<path d=\"M56 137H344M56 131H344\"/><text x=\"90\" y=\"120\">BRIDGE</text>",
      "marker": "C",
      "returnToRoad": true
    }
  ],
  "itemCredit": "© FromSoftware · Eldenpedia",
  "art": [
    {
      "title": "Church of Elleh",
      "label": "Limgrave",
      "caption": "Rest at the grace inside the ruins. The road through the woods continues northeast.",
      "sheet": "scene",
      "tile": 0,
      "stop": 0
    },
    {
      "title": "Gatefront Ruins",
      "label": "Limgrave",
      "caption": "Rest beside the gate to meet Melina. Before leaving, take the stairs in the southern ruins and open the cellar chest for the Whetstone Knife and Storm Stomp.",
      "sheet": "scene",
      "tile": 1,
      "stop": 1
    },
    {
      "title": "Elleh at night",
      "label": "Limgrave",
      "caption": "Look along the broken wall. Tell the seated witch you can call Torrent.",
      "sheet": "scene",
      "tile": 2,
      "stop": 2
    },
    {
      "title": "Stormhill Shack",
      "label": "Limgrave",
      "caption": "Stop at the grace. Check inside the shelter for Roderika.",
      "sheet": "scene",
      "tile": 3,
      "stop": 3
    },
    {
      "title": "Castle approach",
      "label": "Limgrave",
      "caption": "Once Margit falls, rest at the grace and follow the castle approach.",
      "sheet": "scene",
      "tile": 4,
      "stop": 4
    },
    {
      "title": "Stormveil Castle",
      "label": "Limgrave",
      "caption": "The castle lies beyond Margit.",
      "sheet": "scene",
      "tile": 5,
      "stop": 4
    },
    {
      "title": "Boc’s hiding place",
      "label": "Limgrave",
      "caption": "Roll into the talking bush. Listen until Boc mentions going back to the cave.",
      "sheet": "detour",
      "tile": 0,
      "stop": 5
    },
    {
      "title": "Coastal Cave",
      "label": "Limgrave",
      "caption": "After the two chiefs, return to the entrance with the Sewing Needle. The passage ahead leads to the island.",
      "sheet": "detour",
      "tile": 1,
      "stop": 6
    },
    {
      "title": "Third Church of Marika",
      "label": "Limgrave",
      "caption": "Search the basin and the foot of the statue. Mix the Crimson Crystal Tear at a grace.",
      "sheet": "detour",
      "tile": 2,
      "stop": 7
    },
    {
      "title": "Murkwater ravine",
      "label": "Limgrave",
      "caption": "Look on the west bank for the entrance. Stop attacking as soon as Patches surrenders.",
      "sheet": "detour",
      "tile": 3,
      "stop": 8
    },
    {
      "title": "Kalé",
      "label": "Merchant",
      "caption": "Buy a Crafting Kit if you want to make supplies on the road. A torch will help in Coastal Cave.",
      "sheet": "person",
      "tile": 0,
      "stop": 0
    },
    {
      "title": "Melina",
      "label": "Guide",
      "caption": "Accept her offer to level up at Sites of Grace. If you declined earlier, rest again and choose the option to talk to Melina.",
      "sheet": "person",
      "tile": 1,
      "stop": 1
    },
    {
      "title": "Renna",
      "label": "Night visitor",
      "caption": "The blue witch on the church wall gives you the bell and Lone Wolf Ashes. You can keep both even if you change your spirit summon later.",
      "sheet": "person",
      "tile": 2,
      "stop": 2
    },
    {
      "title": "Roderika",
      "label": "Stormhill Shack",
      "caption": "Keep talking until she gives you the Spirit Jellyfish Ashes. If the shack is empty, look for her at Roundtable Hold.",
      "sheet": "person",
      "tile": 3,
      "stop": 3
    },
    {
      "title": "Margit",
      "label": "Castle approach",
      "caption": "He often pauses with his arm raised. Watch for the move that follows before you roll.",
      "sheet": "person",
      "tile": 4,
      "stop": 4
    },
    {
      "title": "Boc",
      "label": "Seamster",
      "caption": "Follow his voice, then roll through the small tree. Speak to him until he mentions a cave.",
      "sheet": "person",
      "tile": 5,
      "stop": 5
    },
    {
      "title": "Demi-Human Chiefs",
      "label": "Coastal Cave",
      "caption": "There are two chiefs. Stay near the entrance at first to avoid drawing both groups at once.",
      "sheet": "person",
      "tile": 6,
      "stop": 6
    },
    {
      "title": "Torrent",
      "label": "Spectral steed",
      "caption": "Use the whistle outdoors. From Gatefront the road to the east takes you over the bridge toward Mistwood.",
      "sheet": "person",
      "tile": 7,
      "stop": 7
    },
    {
      "title": "Patches",
      "label": "Merchant if spared",
      "caption": "Back away when he surrenders and let him finish speaking. Return later to shop.",
      "sheet": "person",
      "tile": 8,
      "stop": 8
    },
    {
      "title": "Crafting Kit",
      "label": "Church of Elleh",
      "caption": "Buy this from Kalé at the campfire to unlock crafting in your menu.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Crafting_Kit",
      "sheet": "object",
      "tile": 0,
      "stop": 0
    },
    {
      "title": "West Limgrave map",
      "label": "Gatefront Ruins",
      "caption": "Look at the base of the tall stone monument on the road through the camp. You can grab the fragment and ride away.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Map_Limgrave,_West",
      "sheet": "object",
      "tile": 1,
      "stop": 1
    },
    {
      "title": "Spectral Steed Whistle",
      "label": "Melina’s accord",
      "caption": "Add the whistle to your pouch. Test it in the open before returning to the church at night.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Spectral_Steed_Whistle",
      "sheet": "object",
      "tile": 2,
      "stop": 1
    },
    {
      "title": "Spirit Calling Bell",
      "label": "Church of Elleh · Night",
      "caption": "Use a spirit ash when the white gravestone icon appears and you have enough resources. The bell stays in your inventory.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Spirit_Calling_Bell",
      "sheet": "object",
      "tile": 3,
      "stop": 2
    },
    {
      "title": "Golden Seed",
      "label": "Stormhill road",
      "caption": "Check beneath the bright sapling. At a grace, choose Flasks to add a charge when you have enough seeds.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Golden_Seed",
      "sheet": "object",
      "tile": 4,
      "stop": 3
    },
    {
      "title": "Sewing Needle",
      "label": "Coastal Cave",
      "caption": "Give Boc the ordinary needle. The Gold Sewing Needle belongs to a later part of his story. You keep the Tailoring Tools.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Sewing_Needle",
      "sheet": "object",
      "tile": 5,
      "stop": 6
    },
    {
      "title": "Flask of Wondrous Physick",
      "label": "Third Church",
      "caption": "A separate flask with one use per rest. Set its effect at a Site of Grace.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Flask_of_Wondrous_Physick",
      "sheet": "object",
      "tile": 6,
      "stop": 7
    },
    {
      "title": "Crimson Crystal Tear",
      "label": "Third Church",
      "caption": "Mix this into the Physick to restore health. The Sacred Tear at the statue improves your regular flasks.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Crimson_Crystal_Tear",
      "sheet": "object",
      "tile": 7,
      "stop": 7
    },
    {
      "title": "Margit’s Shackle",
      "label": "Patches’ shop",
      "caption": "After sparing Patches, return to his shop. The shackle can briefly bind Margit twice during his first phase.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Margit%27s_Shackle",
      "sheet": "object",
      "tile": 8,
      "stop": 8
    },
    {
      "title": "Whetstone Knife",
      "label": "Gatefront · Cellar chest",
      "caption": "This key item lets you change Ashes of War at a Site of Grace.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Whetstone_Knife",
      "sheet": "object",
      "tile": 9,
      "stop": 1
    },
    {
      "title": "Ash of War: Storm Stomp",
      "label": "In the same chest",
      "caption": "Look for Storm Stomp in the Ashes of War menu when resting at a grace.",
      "creditUrl": "https://eldenring.wiki.gg/wiki/Ash_of_War:_Storm_Stomp",
      "sheet": "object",
      "tile": 10,
      "stop": 1
    }
  ],
  "sources": [
    [
      "Shacknews · Cellar stairs",
      "https://www.shacknews.com/article/140618/change-ashes-of-war-site-of-grace-elden-ring"
    ],
    [
      "Eldenpedia · Whetstone Knife",
      "https://eldenring.wiki.gg/wiki/Whetstone_Knife"
    ],
    [
      "PC Gamer · Mount and graces",
      "https://www.pcgamer.com/elden-ring-mount-torrent-spirit-springs/"
    ],
    [
      "PC Gamer · Map fragments",
      "https://www.pcgamer.com/elden-ring-map-fragments-locations/"
    ],
    [
      "PC Gamer · Spirit Calling Bell",
      "https://www.pcgamer.com/elden-ring-spirit-calling-bell-location/"
    ],
    [
      "PowerPyx · Golden Seeds",
      "https://www.powerpyx.com/elden-ring-all-golden-seed-locations/"
    ],
    [
      "Game Informer · Margit",
      "https://gameinformer.com/guide/2022/02/25/how-to-beat-margit-the-fell-omen-elden-ring-boss-guide"
    ],
    [
      "PC Gamer · Boc",
      "https://www.pcgamer.com/elden-ring-boc-quest/"
    ],
    [
      "PC Gamer · Caves",
      "https://www.pcgamer.com/elden-ring-dungeons-locations-guide/"
    ],
    [
      "Elden Ring Wiki · Third Church",
      "https://eldenring.exputer.com/locations/third-church-of-marika"
    ],
    [
      "PC Gamer · Patches",
      "https://www.pcgamer.com/elden-ring-patches-chest-boss/"
    ],
    [
      "Eldenpedia · Roderika",
      "https://eldenring.wiki.gg/wiki/Roderika"
    ],
    [
      "Eldenpedia · Castleward Tunnel",
      "https://eldenring.wiki.gg/wiki/Castleward_Tunnel"
    ]
  ],
  "returns": [{"href":"#side-trips","text":"All side trips"},{"href":"#w5","text":"Stormhill"},{"href":"#margit","text":"Return to Margit →"}],
  "branches": [
    {
      "id": "boc",
      "name": "Boc & the cave",
      "goal": "Return the needle",
      "art": 15
    },
    {
      "id": "w6",
      "name": "The eastern road",
      "goal": "Mix a healing flask",
      "art": 25
    },
    {
      "id": "w4",
      "name": "Murkwater",
      "goal": "Find Margit’s Shackle",
      "art": 18
    }
  ]
};
