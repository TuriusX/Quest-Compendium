// Curated route order is independent of the source guide’s geographic order.
export const limgrave = {
  "key": "elden-ring",
  "slug": "limgrave",
  "game": "Elden Ring",
  "title": "Limgrave",
  "region": "The Lands Between",
  "subtitle": "Follow the howling in Mistwood, hunt for smithing stones or track down Margit’s Shackle. Stormveil can wait.",
  "heading": "Where do you want to go first?",
  "tripsTitle": "Choose a trip",
  "tripsIntro": "Pick a reward or destination",
  "intro": "New to Limgrave? Start at The First Step and follow the first three stops for a mount, a map and spirit summons. Once you have Torrent, pick a trip below. You can return to this list from every route.",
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
      "copy": "Follow the woodland road until you see the soldiers’ camp beneath a huge gate. Skirt the west side of the camp and rest at the **Gatefront** Site of Grace. Accept Melina’s accord to unlock leveling and receive the **Spectral Steed Whistle** for Torrent.\nTurn back toward the camp. Pick up the **West Limgrave map** at the foot of the tall stone pillar on the road.\nBefore you leave, look for stone stairs leading underground in the **southern part of the ruins**. Go down, open the door and loot the chest for the **Whetstone Knife** and **Ash of War: Storm Stomp**.\nFor two more finds, open the chests at the back of the black carriages. The one near the gate holds the **Lordsworn’s Greatsword**. The carriage at the other end of camp holds the **Flail**. If the horn sounds, ride clear and approach each cart from the outside.\nThe knife unlocks the **Ashes of War** menu at Sites of Grace. Rest at Gatefront to try Storm Stomp on a compatible armament.",
      "next": "With the whistle and the knife in your inventory, travel back to the Church of Elleh at night.",
      "help": [
        "Melina didn’t appear",
        "Make sure you actually rested. If you rushed straight here, activate more outdoor graces, including The First Step and the church, then rest at Gatefront again."
      ],
      "ref": "https://www.shacknews.com/article/140618/change-ashes-of-war-site-of-grace-elden-ring",
      "scene": 1,
      "portrait": 11,
      "compare": [
        28,
        29
      ],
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
      "copy": "With the whistle in your inventory, travel back to **Church of Elleh**. If the sun is still up, rest and pass time until nightfall.\nLook for a blue figure sitting on the broken wall. Speak with **Renna** and tell her you can call the spectral steed. She gives you the **Spirit Calling Bell** and **Lone Wolf Ashes**. The bell works automatically when you use an eligible spirit ash.\nWhen a white gravestone icon appears on the left of the screen, use the ashes from your quick items if you have enough FP. If you used a Furlcalling Finger Remedy to look for other players, cancel its effect first.",
      "next": "For an easier first outing, try the mine or the Third Church. Heading straight up the hill? Take the road through Gatefront. If you want Margit’s Shackle, visit Patches in Murkwater before the fight.",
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
      "prerequisite": {
        "href": "#w3",
        "text": "Need Torrent? Start at Gatefront →"
      },
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#mine",
          "text": "Find smithing stones →"
        },
        {
          "href": "#w4",
          "text": "Get the Shackle →"
        },
        {
          "href": "#w5",
          "text": "Stormhill →"
        }
      ]
    },
    {
      "id": "mine",
      "room": "Limgrave Tunnels",
      "title": "Take the ore back to the anvil",
      "copy": "If your hits feel weak, start here. Check your upgrade material at the Church of Elleh first. The mine is especially useful for equipment that takes regular **Smithing Stone [1]**. If the menu asks for a Somber Smithing Stone, these won’t substitute.\nFrom **Agheel Lake North**, descend to the water and hug the **northwest** shore. Look for a tunnel in the rock below the cliff. If Flying Dragon Agheel lands in the shallows, you’ve gone too far into the lake. Return along the edge.\nRide the lift down and touch the grace. Look for **golden deposits** in the walls beside working miners. Pick them up as you go. Draw the lantern carriers away first to avoid their fire. If your attacks bounce, try two-handing or using strike damage.\n**You can leave with the stones now.** For the Stonedigger Troll, step off the second lift onto the side landing partway down. Follow that passage to the next lift and the boss doors. Attack an ankle after a swing, back away when a foot rises and watch for the follow-up. Defeating the troll earns the **Roar Medallion**, which boosts roars and breath attacks.\nBack at **Elleh**, use the smithing table beside Kalé. The first three regular upgrades take two, four and six stones respectively, plus runes. Spend them on your favorite first. You can come back for +3 when you have twelve stones in total.",
      "next": "From the mine, follow the shore east to the river mouth for Murkwater. For better healing, start at Agheel Lake North and take the bridge instead.",
      "help": [
        "I rode the lift all the way down",
        "Collect the ore off the lower passage, then ride back up facing the opening in the shaft. Step across when the lift reaches the wooden landing."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-dungeons-locations-guide/",
      "scene": 30,
      "objects": [],
      "pins": [
        {
          "name": "Lake North",
          "hint": "Descend to the northwest edge of the lake. Keep the cliff close.",
          "x": 301,
          "y": 52
        },
        {
          "name": "Mine",
          "hint": "Look for the mine opening at water level. Take the lift down and gather gold deposits from the walls.",
          "x": 170,
          "y": 88
        },
        {
          "name": "Elleh",
          "hint": "Return to the church anvil with your stones and runes.",
          "x": 63,
          "y": 154
        }
      ],
      "path": "M301 52Q212 40 170 88L63 154",
      "floor": "<path d=\"M128 184Q113 96 211 83T344 105\"/><text x=\"220\" y=\"150\">LAKE</text>",
      "marker": "A",
      "group": "Around the lake",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#w4",
          "text": "Get the Shackle →"
        },
        {
          "href": "#w6",
          "text": "Improve healing →"
        }
      ]
    },
    {
      "id": "w4",
      "sourceTitle": "Ravines and Southern Waters",
      "room": "Murkwater",
      "title": "Spare Patches for Margit’s Shackle",
      "copy": "**Considering the Shackle?** It costs **5,000 runes** and works twice in the first phase. You can open the shop now and come back with the money. If that would empty your purse, try a weapon upgrade first.\nFrom **Agheel Lake North**, descend to the shallows and follow the river north under the road bridge. When **Bloody Finger Nerijus** invades, retreat toward the bridge. Dodge sideways through his red projectiles. If **Yura** joins, let him draw attention before you move in. Defeat Nerijus for **Reduvia** and the cave entrance will open.\nLook for the entrance to **Murkwater Cave** on the west bank. Rest inside. Watch for low ropes with bells in the first room. Step around them to avoid calling the bandits over, then take the right-hand tunnel to the chest.\nOpening it starts the fight with **Patches**. Use single hits as he approaches half health. As soon as he begs for mercy, **stop attacking**. Let him finish, speak to him and forgive him. Rest and return to buy **Margit’s Shackle**. Leave the new chest alone unless you want an unexpected trip to Mistwood.",
      "next": "Put the Shackle in a quick item slot before the fog. For another trip from the lake, return to Agheel Lake North and listen for Boc.",
      "help": [
        "I killed Patches. Can I still get the Shackle?",
        "Take Patches’ Bell Bearing to the Twin Maiden Husks at Roundtable Hold. After you offer it, look in his shop inventory. The price is still 5,000 runes."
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
          "hint": "Find the western cave. Spare Patches when he begs, then return with 5,000 runes for Margit’s Shackle.",
          "x": 146,
          "y": 45
        }
      ],
      "path": "M208 161L202 104L146 45",
      "floor": "<path d=\"M56 137H344M56 131H344\"/><text x=\"90\" y=\"120\">BRIDGE</text>",
      "marker": "B",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#boc",
          "text": "Find Boc →"
        },
        {
          "href": "#w5",
          "text": "Stormhill →"
        },
        {
          "href": "#margit",
          "text": "Margit →"
        }
      ]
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
      "marker": "C1"
    },
    {
      "id": "w2",
      "sourceTitle": "Coastal Cave and the Offshore Path",
      "room": "Coastal Cave",
      "title": "Bring Boc his needle",
      "copy": "If you haven’t heard Boc’s voice yet, find him near **Agheel Lake North** first. From the Church of Elleh, take the slope down to the western beach.\nFollow the beach south and look for **Coastal Cave** in the cliff face. Activate the grace inside and speak to Boc nearby. Bring a torch or lantern into the darkness.\nWork down to the **Demi-Human Chiefs**. Try to draw the nearer group toward the entrance before going deeper. Defeat both chiefs to receive the Tailoring Tools and Sewing Needle.\nFor the **Church of Dragon Communion**, walk past the chiefs through the far tunnel instead of using the return prompt. Touch the island grace so you can come back with a Dragon Heart to trade for an incantation.\nReturn to the cave entrance grace and offer Boc the ordinary **Sewing Needle**. You keep the tools.",
      "next": "For the healing flask, travel back to Agheel Lake North and cross the road bridge east.",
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
      "marker": "C2",
      "prerequisite": {
        "href": "#boc",
        "text": "Find Boc before entering the cave →"
      },
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#w6",
          "text": "Improve healing →"
        },
        {
          "href": "#w5",
          "text": "Stormhill →"
        }
      ]
    },
    {
      "id": "w6",
      "sourceTitle": "The Wilds of East Limgrave",
      "room": "Third Church",
      "title": "Take the east road to the church",
      "copy": "From Agheel Lake North, follow the road east across the bridge and continue toward Mistwood. Listen for **Kenneth Haight** calling from the top of a fallen stone arch north of Mistwood Outskirts. Ride up the sloping end and hear his request to clear Fort Haight. You can also visit the fort on your own.\nAt the fork, take the northeastern road to the **Third Church of Marika**.\nTake the **Flask of Wondrous Physick** and the **Crimson Crystal Tear** from the basin. Look at the foot of the statue for a **Sacred Tear**.\nRest at the grace. Choose Mix Wondrous Physick and add the Crimson Crystal Tear. Under Flasks, use the Sacred Tear to improve your regular flasks.",
      "next": "Ride south on the forest road for the eastern map and a second ingredient for the Physick. If healing was all you came for, return to Gatefront.",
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
      "marker": "D",
      "group": "East & south",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#mistwood",
          "text": "Follow the howl →"
        },
        {
          "href": "#fort",
          "text": "Go to Fort Haight →"
        },
        {
          "href": "#w5",
          "text": "Stormhill →"
        }
      ]
    },
    {
      "id": "mistwood",
      "room": "Mistwood",
      "title": "Follow the howling to Blaidd",
      "copy": "Ride south from the Third Church along the forest road. Grab the **East Limgrave map** from the stone pillar by the road. Keep riding if the Runebear nearby turns toward you. You don’t need to defeat it to fill in the map.\nAt the **Minor Erdtree** in the forest, look for the stone basin at its base. Take the **Greenspill Crystal Tear** for more stamina and the **Spiked Cracked Tear** for stronger charged attacks. Mix one with your healing tear at a grace.\nGo west of the tree to **Mistwood Ruins**. When you hear howling, note the ruined tower on your map. Travel back to the Church of Elleh and ask Kalé about the howling to learn **Finger Snap**. Return to the tower, use that gesture below the howling and speak to **Blaidd** about Darriwil.\nFor the **Axe Talisman**, crouch past the sleeping Runebear at the cellar stairs. Take the chest below. It pairs well with the Spiked Cracked Tear if you like charged attacks. Leave the cellar for later if the bear wakes.",
      "next": "For Kenneth’s fort, rejoin the forest road south. To follow Blaidd’s lead, head for the hills above Agheel Lake South.",
      "help": [
        "I can’t get Blaidd to come down",
        "Listen for the howl before asking Kalé. Stand close to the tower and use Finger Snap from the Gestures menu. If Blaidd has moved on in another quest, you can still fight Darriwil alone."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-blaidd-quest-armor-darriwil/",
      "scene": 31,
      "objects": [],
      "pins": [
        {
          "name": "Map stone",
          "hint": "Ride south from the Third Church and check beside the forest road.",
          "x": 180,
          "y": 43
        },
        {
          "name": "Basin",
          "hint": "Check the basin at the Minor Erdtree for both Crystal Tears.",
          "x": 295,
          "y": 113
        },
        {
          "name": "Ruins",
          "hint": "Look west of the tree for the ruined tower. Hear the howl before returning to Kalé.",
          "x": 80,
          "y": 150
        }
      ],
      "path": "M180 43L295 113L80 150",
      "floor": "<path d=\"M153 19Q182 103 154 188\"/><text x=\"36\" y=\"58\">FOREST</text>",
      "marker": "E",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#fort",
          "text": "Help Kenneth →"
        },
        {
          "href": "#hound",
          "text": "Hunt Darriwil →"
        }
      ]
    },
    {
      "id": "fort",
      "room": "Fort Haight",
      "title": "Find both the rooftop knight and the tower chest",
      "copy": "Follow the road south through Mistwood until it curves toward the coast. Activate **Fort Haight West** before the climb. Ride across the line of fire on the approach and pick up the **Golden Seed** under the glowing sapling near the entrance.\nInside, get under cover from the fire pots. Clear the rats and soldiers in small groups before climbing the stairs. Look in the ground-floor room for **Nomadic Warrior’s Cookbook [6]**, which teaches Blood Grease.\nOn the rampart, give the knight space when he winds up a red slash. Dodge across it and strike while he recovers. Defeat him for **Ash of War: Bloody Slash**. That clears the fort for Kenneth, but there’s still a reason to climb higher.\nTake the ladder inside the tower and open the chest for the **Dectus Medallion (Left)**. Keep it for the Grand Lift of Dectus. The other half is in Fort Faroth in Dragonbarrow, a much tougher trip you can save for later.\nReturn to **Kenneth Haight** on the fallen arch north of Mistwood Outskirts for the **Erdsteel Dagger**. Keep talking if you want to enter his service.",
      "next": "Spend the seed at a grace if you have enough. To finish Blaidd’s hunt, return to the lake and take the road south.",
      "help": [
        "I cleared the fort but Kenneth won’t reward me",
        "Check the upper rampart for the knight who uses the red slash. Opening the medallion chest alone won’t complete Kenneth’s request. Speak to Kenneth again on the fallen arch."
      ],
      "ref": "https://eldenring.wiki.gg/wiki/Fort_Haight",
      "scene": 32,
      "objects": [],
      "pins": [
        {
          "name": "West grace",
          "hint": "Rest at Fort Haight West, then ride up toward the fort.",
          "x": 50,
          "y": 105
        },
        {
          "name": "Gate",
          "hint": "Look for the glowing sapling outside the fort before you go in.",
          "x": 169,
          "y": 141
        },
        {
          "name": "Tower",
          "hint": "Defeat the knight on the rampart and climb the tower ladder for the left half.",
          "x": 300,
          "y": 55
        }
      ],
      "path": "M50 105L169 141L300 55",
      "floor": "<path d=\"M198 173V45H331V173Z\"/><text x=\"255\" y=\"151\">FORT</text>",
      "marker": "F",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#hound",
          "text": "Hunt Darriwil →"
        },
        {
          "href": "#w5",
          "text": "Stormhill →"
        }
      ],
      "prerequisite": {
        "href": "#w6",
        "text": "Looking for Kenneth? Find the broken arch →"
      }
    },
    {
      "id": "hound",
      "room": "Forlorn Hound Evergaol",
      "title": "Call Blaidd inside the stone circle",
      "copy": "Take the road along the **east side of Agheel Lake**. If you use sorcery, stop at **Waypoint Ruins** on the way south. Find the cellar, dodge past Mad Pumpkin Head’s swings to hit his body below the helmet, then open the door behind him to meet **Sorceress Sellen**.\nFor a quick detour into the lake, look for the **Dragon-Burnt Ruins**. Use Torrent to jump the wall into the enclosed southeastern courtyard. The cellar here holds the **Twinblade**. If you see rats in the basement, you’re at the other chest. It traps you and sends you to Sellia Crystal Tunnel.\nFrom **Agheel Lake South**, ride uphill to the southwest. Stop at the large circular stone platform **before** the Bridge of Sacrifice. Examine the center to enter the **Forlorn Hound Evergaol**. If Blaidd agreed to help, use his gold sign **inside** before approaching the purple glow.\n**Bloodhound Knight Darriwil** closes gaps quickly. Wait for him to reappear before dodging, let his sequence finish and land one hit. If he’s chasing Blaidd, come in from the side. Back away between exchanges to let your bleed meter fall.\nYou receive **Bloodhound’s Fang** on victory. Speak to Blaidd outside the circle for a **Somber Smithing Stone [2]** if you followed his quest. Talk again to hear about Iji. The Fang needs a Somber [1] before you can use that [2].",
      "next": "Keep exploring south across the Bridge of Sacrifice, or warp to Gatefront and ride north to Stormhill.",
      "help": [
        "There’s no summon sign",
        "Blaidd’s sign is inside the evergaol after your conversation at Mistwood Ruins. If you haven’t met him, return to the howling tower or take on the fight solo. Ordinary spirit ashes won’t work here."
      ],
      "ref": "https://www.pcgamer.com/elden-ring-blaidd-quest-armor-darriwil/",
      "scene": 33,
      "objects": [],
      "pins": [
        {
          "name": "Lake South",
          "hint": "Follow the eastern road around the lake to Agheel Lake South.",
          "x": 274,
          "y": 45
        },
        {
          "name": "Evergaol",
          "hint": "Ride southwest uphill from the grace and look for a circle of flat stone.",
          "x": 104,
          "y": 124
        },
        {
          "name": "Bridge",
          "hint": "The Bridge of Sacrifice is farther south. Turn back uphill if you reach the crossing first.",
          "x": 250,
          "y": 175
        }
      ],
      "path": "M274 45L104 124L250 175",
      "floor": "<circle cx=\"104\" cy=\"124\" r=\"42\"/><path d=\"M294 29Q211 132 250 187\"/>",
      "marker": "G",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "../weeping-peninsula/",
          "text": "Weeping Peninsula →"
        },
        {
          "href": "#w5",
          "text": "Stormhill →"
        }
      ],
      "prerequisite": {
        "href": "#mistwood",
        "text": "Want help inside the evergaol? Meet Blaidd first →"
      }
    },
    {
      "id": "w5",
      "sourceTitle": "Stormhill Exploration",
      "room": "Stormhill",
      "title": "Pick up a Golden Seed and meet Roderika",
      "copy": "Start at Gatefront and ride through the arch into **Stormgate**. A troll drops onto the road ahead. Stay on Torrent and keep moving past the archers rather than stopping under the arch.\nFollow the uphill road. Take the **Golden Seed** from the base of the little glowing tree beside the road. At the **Stormhill Shack** grace, choose Flasks to spend it on an extra flask charge if you have enough seeds.\nSpeak with **Roderika** inside until she gives you the **Spirit Jellyfish Ashes**. If she has already moved on, talk to her at Roundtable Hold.\nCheck the platform beside the shack for a **Stonesword Key**. For new skills, follow the road east through the woods to **Warmaster’s Shack** during the day. Talk to Bernahl about his Ashes of War. At night the Bell Bearing Hunter can appear in his place.\nFor the **Uchigatana**, continue east toward Saintsbridge. Before the bridge, look in the cliff to the north for **Deathtouched Catacombs**. Downstairs, check the low passage beside the stairway for the ledge with the blade. Strike the glowing remains of fallen skeletons before they reform. Pull the lever deeper inside, then return to the boss door. The Black Knife Assassin drops the **Assassin’s Crimson Dagger**. Open the chest behind the boss for **Deathroot**.",
      "next": "The castle road bends northwest. If you still want the Shackle, leave from the shack grace for Murkwater now. Once you have it, fast travel back here.",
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
      "marker": "4",
      "group": "Road to Stormveil",
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "#w4",
          "text": "Get the Shackle →"
        },
        {
          "href": "#margit",
          "text": "Margit →"
        }
      ]
    },
    {
      "id": "margit",
      "room": "Castleward Tunnel",
      "title": "Read Margit’s delayed swings and hammer leap",
      "copy": "Follow the road northwest from Stormhill Shack, ride past the barricades and rest at **Castleward Tunnel**. Spend spare runes. If you want a companion, look for **Sorcerer Rogier’s** gold sign outside the fog. Inside, summon wolves or the jellyfish when you see the white gravestone icon.\n**If you bought Margit’s Shackle**, use it from a quick slot while he’s on his feet. Close in for a charged hit or cast while he’s pinned. Let him stand up before using it again. You get **two uses per attempt**, both before the golden hammer appears.\n**Without the Shackle**, give yourself room in the middle of the bridge. When Margit holds his staff overhead, wait for his arm to come down before rolling. Strike once after the slam and save stamina for a quick dagger follow-up. If he turns to your summon, use that opening to heal or cast.\n**When he draws the hammer**, back out of the sword flurry. For the long jumping slam, roll toward him just before he lands. Turn, hit once or twice during recovery and move back toward the center. If you stay behind him, watch for his tail sweep.\nVictory earns a **Talisman Pouch**. Equip another talisman, touch the new grace and follow the steps up to **Stormveil Main Gate**.",
      "next": "At the gate, talk to Gostoc before choosing between the front entrance and the cliffside path.",
      "help": [
        "I’m still getting overwhelmed",
        "If the fight lasts too long, take smithing stones to Elleh. If your heals barely refill your bar, spend the Sacred Tear from the Third Church at a grace. For more levels and additional churches, head south across the Bridge of Sacrifice to the Weeping Peninsula."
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
          "hint": "Equip the Shackle before crossing the fog. Look nearby for Rogier’s gold sign. Use the Shackle up to twice before the hammer comes out.",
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
      "links": [
        {
          "href": "#side-trips",
          "text": "Choose another trip"
        },
        {
          "href": "../stormveil-castle/",
          "text": "Stormveil Castle →"
        }
      ],
      "prerequisite": {
        "href": "#w4",
        "text": "Want Margit’s Shackle before entering? Visit Patches →"
      }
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
      "stop": 11
    },
    {
      "title": "Castle approach",
      "label": "Limgrave",
      "caption": "Rest inside Castleward Tunnel. Equip the Shackle here if you bought it from Patches.",
      "sheet": "scene",
      "tile": 4,
      "stop": 12
    },
    {
      "title": "Stormveil Castle",
      "label": "Limgrave",
      "caption": "The castle lies beyond Margit.",
      "sheet": "scene",
      "tile": 5,
      "stop": 12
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
      "stop": 4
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
      "stop": 11
    },
    {
      "title": "Margit",
      "label": "Castle approach",
      "caption": "He often pauses with his arm raised. Watch for the move that follows before you roll.",
      "sheet": "person",
      "tile": 4,
      "stop": 12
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
      "stop": 4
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
      "stop": 11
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
      "stop": 4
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
    },
    {
      "title": "Limgrave Tunnels",
      "label": "Limgrave",
      "caption": "Look for the mine opening at water level. Take the lift down and gather gold deposits from the walls.",
      "sheet": "roads",
      "tile": 0,
      "stop": 3
    },
    {
      "title": "Mistwood",
      "label": "Limgrave",
      "caption": "Check the basin at the Minor Erdtree for both Crystal Tears.",
      "sheet": "roads",
      "tile": 1,
      "stop": 8
    },
    {
      "title": "Fort Haight",
      "label": "Limgrave",
      "caption": "Look for the glowing sapling outside the fort before you go in.",
      "sheet": "roads",
      "tile": 2,
      "stop": 9
    },
    {
      "title": "Forlorn Hound Evergaol",
      "label": "Limgrave",
      "caption": "Ride southwest uphill from the grace and look for a circle of flat stone.",
      "sheet": "roads",
      "tile": 3,
      "stop": 10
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
    ],
    [
      "PowerPyx · Gatefront carriages",
      "https://www.powerpyx.com/elden-ring-limgrave-walkthrough/"
    ],
    [
      "Elden Ring Wiki · Limgrave Tunnels",
      "https://eldenring.exputer.com/locations/limgrave-tunnels"
    ],
    [
      "PC Gamer · Blaidd and Darriwil",
      "https://www.pcgamer.com/elden-ring-blaidd-quest-armor-darriwil/"
    ],
    [
      "Elden Ring Wiki · Mistwood",
      "https://eldenring.exputer.com/locations/mistwood-ruins"
    ],
    [
      "Eldenpedia · Smithing stone",
      "https://eldenring.wiki.gg/wiki/Smithing_stone"
    ],
    [
      "Eldenpedia · Reduvia",
      "https://eldenring.wiki.gg/wiki/Reduvia"
    ],
    [
      "Eldenpedia · Patches' Bell Bearing",
      "https://eldenring.wiki.gg/wiki/Patches%27_Bell_Bearing"
    ],
    [
      "Eldenpedia · Church of Dragon Communion",
      "https://eldenring.wiki.gg/wiki/Church_of_Dragon_Communion"
    ],
    [
      "Eldenpedia · Kenneth",
      "https://eldenring.wiki.gg/wiki/Kenneth"
    ],
    [
      "Eldenpedia · Axe Talisman",
      "https://eldenring.wiki.gg/wiki/Axe_Talisman"
    ],
    [
      "Eldenpedia · Fort Haight",
      "https://eldenring.wiki.gg/wiki/Fort_Haight"
    ],
    [
      "Eldenpedia · Blaidd the Half-Wolf",
      "https://eldenring.wiki.gg/wiki/Blaidd_the_Half-Wolf"
    ],
    [
      "Eldenpedia · Twinblade",
      "https://eldenring.wiki.gg/wiki/Twinblade"
    ],
    [
      "Eldenpedia · Mad Pumpkin Head",
      "https://eldenring.wiki.gg/wiki/Mad_Pumpkin_Head"
    ],
    [
      "Eldenpedia · Stormhill Shack",
      "https://eldenring.wiki.gg/wiki/Stormhill_Shack"
    ],
    [
      "Eldenpedia · Bell Bearing Hunter",
      "https://eldenring.wiki.gg/wiki/Bell_Bearing_Hunter"
    ],
    [
      "Eldenpedia · Deathtouched Catacombs",
      "https://eldenring.wiki.gg/wiki/Deathtouched_Catacombs"
    ],
    [
      "Eldenpedia · Margit",
      "https://eldenring.wiki.gg/wiki/Margit"
    ],
    [
      "Eldenpedia · Talisman Pouch",
      "https://eldenring.wiki.gg/wiki/Talisman_Pouch"
    ],
    [
      "Eldenpedia · Patches",
      "https://eldenring.wiki.gg/wiki/Patches"
    ],
    [
      "Elden Ring Wiki · Forlorn Hound Evergaol",
      "https://eldenring.exputer.com/locations/forlorn-hound-evergaol"
    ],
    [
      "Push Square · Kenneth’s errand",
      "https://www.pushsquare.com/guides/elden-ring-how-to-complete-kenneth-haights-quest"
    ]
  ],
  "branches": [
    {
      "id": "mine",
      "name": "Limgrave Tunnels",
      "goal": "Upgrade at Elleh",
      "art": 30
    },
    {
      "id": "w4",
      "name": "Murkwater",
      "goal": "Margit’s Shackle",
      "art": 18
    },
    {
      "id": "boc",
      "name": "Boc & the coast",
      "goal": "Sewing Needle",
      "art": 15
    },
    {
      "id": "w6",
      "name": "Third Church",
      "goal": "Stronger healing",
      "art": 8
    },
    {
      "id": "mistwood",
      "name": "Mistwood",
      "goal": "Meet Blaidd",
      "art": 31
    },
    {
      "id": "fort",
      "name": "Fort Haight",
      "goal": "Dectus Medallion",
      "art": 32
    },
    {
      "id": "hound",
      "name": "Forlorn Hound",
      "goal": "Bloodhound’s Fang",
      "art": 33
    },
    {
      "id": "w5",
      "name": "Stormhill",
      "goal": "Seed & jellyfish",
      "art": 13
    },
    {
      "id": "margit",
      "name": "Castleward Tunnel",
      "goal": "Fight Margit",
      "art": 14
    }
  ]
};
