// English editorial edition. Tile numbers are zero-based within each WebP sheet.
export const nautiloid = {
  "game": "Baldur’s Gate 3",
  "key": "baldur-s-gate-3",
  "slug": "nautiloid",
  "title": "Nautiloid",
  "region": "Prologue",
  "subtitle": "Find allies aboard the burning ship and reach the helm before the nautiloid falls.",
  "intro": "Explore at your own pace until you reach the helm. That’s when the 15-turn countdown begins.",
  "heading": "Escape the ship",
  "closingScene": 5,
  "stops": [
    {
      "id": "w1",
      "sourceTitle": "Break Out in the Nursery",
      "room": "The nursery",
      "title": "Take the west door",
      "copy": "Start beside your broken pod. Walk around the **tadpole pool** in the middle of the room. Touching it can hurt you, and there’s nothing inside you need.\nHead for the **west door** beside the glowing blue restoration device. Use it if you lost health, then step through. You’ll hear a voice calling from above.",
      "next": "Look up for the raised platform in the next room.",
      "help": [
        "The door looks like part of the wall",
        "Look for the fleshy opening beside the blue device. Hold the highlight key on PC to pick out nearby objects."
      ],
      "ref": 1,
      "scene": 0,
      "portrait": null,
      "objects": [
        10
      ],
      "pins": [
        {
          "name": "Broken pod",
          "hint": "Walk around the pool. There’s no need to investigate it.",
          "x": 276,
          "y": 151
        },
        {
          "name": "Raised path",
          "hint": "Optional. Check the eastern table for the Rune Slate, then turn back toward the west.",
          "x": 325,
          "y": 65
        },
        {
          "name": "West door",
          "hint": "Look beside the restoration device at X 24, Y −423.",
          "x": 73,
          "y": 113
        }
      ],
      "path": "M276 151Q322 135 325 65 Q215 5 122 54L73 113",
      "floor": "<ellipse cx=\"190\" cy=\"111\" rx=\"63\" ry=\"41\"/><ellipse cx=\"190\" cy=\"111\" rx=\"51\" ry=\"33\"/><text x=\"190\" y=\"115\">POOL</text><path d=\"M41 80L41 143M47 80V143\"/><text x=\"63\" y=\"64\">WEST</text><text x=\"321\" y=\"31\">EAST</text>"
    },
    {
      "id": "w2",
      "sourceTitle": "Extract Us in the Surgery Room",
      "room": "Surgery room",
      "title": "Ride the lift to Myrnath",
      "copy": "Find the **Neural Apparatus** beneath the raised platform and use it to ride up. The voice is coming from Myrnath, the elf in the chair.\nIf you want an extra ally, examine him and attempt to free the creature. Pick a check that suits your character. Leave the creature intact and welcome **Us** into your group. If you’d rather move on, you can leave the chair alone.",
      "next": "Take the lift back down and head out onto the exposed deck.",
      "help": [
        "I failed the check",
        "You can still escape. Leave the chair, take the lift down and continue outside to find Lae’zel."
      ],
      "ref": 2,
      "scene": 1,
      "portrait": 6,
      "objects": [
        11
      ],
      "pins": [
        {
          "name": "Lift",
          "hint": "Stand on the platform in the middle of the room.",
          "x": 76,
          "y": 156
        },
        {
          "name": "Myrnath",
          "hint": "Ride up and speak to the voice in the chair. Recruiting Us is optional.",
          "x": 191,
          "y": 58
        },
        {
          "name": "Outer deck",
          "hint": "Take the lift down and leave the surgery room.",
          "x": 314,
          "y": 156
        }
      ],
      "path": "M76 156L76 58H191V156H314",
      "floor": "<path d=\"M42 93H337M42 98H337M114 119V180M116 119V180\"/><text x=\"279\" y=\"67\">UPPER LEVEL</text><text x=\"259\" y=\"185\">DECK LEVEL</text>"
    },
    {
      "id": "w3",
      "sourceTitle": "Clear the Balcony with Lae'zel",
      "room": "Outer deck",
      "title": "Clear the deck with Lae’zel",
      "copy": "Follow the scorched deck until **Lae’zel** intercepts you. Agree to reach the helm together. Just beyond her, a group of imps blocks the way.\nHave Lae’zel close the distance while your other characters attack from range. After the fight, use the restoration device nearby. Look for the climbable **arterial mesh** and climb to the upper deck.",
      "next": "Follow the upper path through the opening into the room with two occupied chairs.",
      "help": [
        "Lae’zel isn’t joining me",
        "If you’re playing as Lae’zel, look for Losiir instead. The path through the imp encounter stays the same."
      ],
      "ref": 4,
      "scene": 2,
      "portrait": 7,
      "objects": [
        12
      ],
      "pins": [
        {
          "name": "Meet Lae’zel",
          "hint": "Accept her help when she drops onto the deck.",
          "x": 63,
          "y": 157
        },
        {
          "name": "Three imps",
          "hint": "Clear the encounter. Check for a restoration device to the north.",
          "x": 190,
          "y": 118
        },
        {
          "name": "Arterial mesh",
          "hint": "Climb the mesh to the north and follow the deck into the pod chamber.",
          "x": 313,
          "y": 57
        }
      ],
      "path": "M63 157L190 118L255 122L313 57",
      "floor": "<path d=\"M260 30H341M260 37H341M260 44H341M260 51H341M260 58H341M265 30V68M275 30V68M285 30V68M295 30V68M305 30V68M315 30V68M325 30V68M335 30V68\"/><text x=\"190\" y=\"42\">NORTH ↑</text><text x=\"190\" y=\"84\">IMPS</text>"
    },
    {
      "id": "w4",
      "sourceTitle": "Free Shadowheart in the Ceremorphosis Chambers",
      "room": "Pod chamber",
      "title": "Find the rune for Shadowheart",
      "copy": "Pass the two chairs and look for **Shadowheart’s pod**. Examine the console next to her. The empty socket tells you what you’re looking for.\nTake the east exit into the adjoining chamber. Take the **Gold Key** from the dead thrall just inside. Keep going past the standing pod to the body at the far end for the **Eldritch Rune**. The two bodies hold different items.\nReturn to Shadowheart, insert the Eldritch Rune into her console and use the illithid option to open the pod. Invite her along. Use the Gold Key on the **Elaborate Reliquary** beside her pod.\nBefore going through the helm doors, use the restoration device. If you want the Everburn Blade, prepare Command on a character who knows the spell.",
      "next": "Once everyone is ready, go through the helm doors together.",
      "help": [
        "The console won’t respond",
        "Check which body you searched. A Gold Key opens the chest. Continue past the other pod to find the rune on the far corpse. Some characters can also open the pod directly."
      ],
      "ref": 7,
      "scene": 3,
      "portrait": 8,
      "compare": [14, 13],
      "objects": [
        15,
        16,
        17
      ],
      "pins": [
        {
          "name": "Pod & console",
          "hint": "Examine the console, then leave by the eastern passage.",
          "x": 55,
          "y": 104
        },
        {
          "name": "Gold Key",
          "hint": "Optional. The first body has the key at X 31, Y −355. It opens a chest.",
          "x": 193,
          "y": 104,
          "ref": 8
        },
        {
          "name": "Eldritch Rune",
          "hint": "Continue east. Search the far body at X 62, Y −355, then go back to the console.",
          "x": 327,
          "y": 104,
          "ref": 8
        }
      ],
      "path": "M55 104H327 M327 125Q187 203 55 125",
      "floor": "<path d=\"M115 15V80M115 130V195M120 15V80M120 130V195\"/><text x=\"64\" y=\"51\">POD ROOM</text><text x=\"240\" y=\"51\">EAST CHAMBER</text><text x=\"194\" y=\"181\">← RETURN</text>"
    },
    {
      "id": "w5",
      "sourceTitle": "Escape the Nautiloid Helm",
      "room": "The helm",
      "title": "Reach the transponder in 15 turns",
      "copy": "You have **15 turns**. Identify the transponder on the far west side of the helm and choose one party member to reach it. Keep that character moving each turn.\nThe mind flayer and Commander Zhalk are occupied with each other. Go around them. Use Dash to cover open ground while the others clear imps from your route. More enemies arrive as you approach the far end.\nIf you want the **Everburn Blade**, have Shadowheart cast **Command → Drop** on Zhalk while your runner moves ahead. If the spell succeeds, pick up the sword from the floor beside him. You can leave him alive. If you’re short on turns, go straight to the controls.\nWhen you reach the **transponder**, select it and connect the nerves. This ends the encounter for the whole party, so finish any optional looting first.",
      "next": "After the crash, pick up the trail on the Ravaged Beach.",
      "help": [
        "Do I need to beat Zhalk?",
        "No. Select a mobile party member, use Dash and aim for the far console. One character reaching it is enough."
      ],
      "ref": 9,
      "scene": 4,
      "portrait": 9,
      "expandItems": true,
      "objects": [
        18
      ],
      "pins": [
        {
          "name": "East entrance",
          "hint": "Pick your runner before moving the group into the fight.",
          "x": 322,
          "y": 113
        },
        {
          "name": "Zhalk",
          "hint": "The cambion and mind flayer are fighting each other. Slip past them.",
          "x": 190,
          "y": 145
        },
        {
          "name": "Transponder",
          "hint": "Continue to the far west end. Interact and connect the nerves before turn 15 ends.",
          "x": 61,
          "y": 78
        }
      ],
      "path": "M322 113Q285 145 190 145Q80 145 61 78",
      "floor": "<circle cx=\"188\" cy=\"84\" r=\"35\"/><circle cx=\"188\" cy=\"84\" r=\"41\" stroke-dasharray=\"3 4\"/><text x=\"188\" y=\"88\">DUEL</text><text x=\"62\" y=\"39\">WEST</text><text x=\"322\" y=\"72\">EAST</text>"
    }
  ],
  "itemCredit": "© Larian Studios · bg3.wiki",
  "art": [
    {
      "title": "The nursery",
      "label": "Scene",
      "caption": "Keep the pool at a distance. The way out is on the west side beside the restoration device.",
      "stop": 0,
      "sheet": "scene",
      "tile": 0
    },
    {
      "title": "Surgery platform",
      "label": "Scene",
      "caption": "Use the Neural Apparatus in the middle of the room to reach Myrnath above.",
      "stop": 1,
      "sheet": "scene",
      "tile": 1
    },
    {
      "title": "The outer deck",
      "label": "Scene",
      "caption": "Once the imps are down, look north for the climbable mesh.",
      "stop": 2,
      "sheet": "scene",
      "tile": 2
    },
    {
      "title": "Shadowheart’s pod",
      "label": "Scene",
      "caption": "The console is beside the pod. Find its rune in the eastern chamber.",
      "stop": 3,
      "sheet": "scene",
      "tile": 3
    },
    {
      "title": "The helm",
      "label": "Scene",
      "caption": "The transponder is at the far west end. A single party member can end the encounter.",
      "stop": 4,
      "sheet": "scene",
      "tile": 4
    },
    {
      "title": "Ravaged Beach",
      "label": "Scene",
      "caption": "The next chapter begins on the coast.",
      "stop": 4,
      "sheet": "scene",
      "tile": 5
    },
    {
      "title": "Us",
      "label": "Optional ally",
      "caption": "A small intellect devourer with four clawed legs. The voice in the surgery room belongs to Us. Free the creature from Myrnath and let it join you.",
      "stop": 1,
      "sheet": "person",
      "tile": 0
    },
    {
      "title": "Lae’zel",
      "label": "Githyanki fighter",
      "caption": "The armoured warrior who drops onto the outer deck. She wants to reach the helm as much as you do. Agree to go together. If you chose Lae’zel as your origin, Losiir meets you here instead.",
      "stop": 2,
      "sheet": "person",
      "tile": 1
    },
    {
      "title": "Shadowheart",
      "label": "Half-elf cleric",
      "caption": "The prisoner calling from the sealed pod. Her healing and Command spell can help in the helm. Free her, invite her along and check prepared spells before leaving.",
      "stop": 3,
      "sheet": "person",
      "tile": 2
    },
    {
      "title": "Commander Zhalk",
      "label": "Optional opponent",
      "caption": "The horned cambion locked in combat with the mind flayer. You can run past him. For the Everburn Blade, try Command → Drop before your runner reaches the transponder.",
      "stop": 4,
      "sheet": "person",
      "tile": 3
    },
    {
      "title": "Rune Slate",
      "label": "Nursery · Raised path",
      "caption": "Read it for a vision. Look on the eastern path at X 50, Y −408. This slate does not unlock the pod.",
      "stop": 0,
      "creditUrl": "https://bg3.wiki/wiki/Rune_Slate",
      "sheet": "object",
      "tile": 0
    },
    {
      "title": "Neural Apparatus",
      "label": "Surgery room · Lift",
      "caption": "Stand on the central lift and interact with this control to ride up to the chair.",
      "stop": 1,
      "creditUrl": "https://bg3.wiki/wiki/Neural_Apparatus",
      "sheet": "object",
      "tile": 1
    },
    {
      "title": "Githyanki Half Plate",
      "label": "Medium armour",
      "caption": "Lae’zel wears this when she joins. It provides 15 AC plus up to 2 from Dexterity.",
      "stop": 2,
      "creditUrl": "https://bg3.wiki/wiki/Githyanki_Half_Plate",
      "sheet": "object",
      "tile": 2
    },
    {
      "title": "Eldritch Rune",
      "label": "Far body · X 62, Y −355",
      "caption": "Take it back to the empty socket in the console next to Shadowheart.",
      "stop": 3,
      "creditUrl": "https://bg3.wiki/wiki/Eldritch_Rune",
      "sheet": "object",
      "tile": 3
    },
    {
      "title": "Gold Key",
      "label": "Near body · X 31, Y −355",
      "caption": "Opens the Elaborate Reliquary. Keep going east for the rune.",
      "stop": 3,
      "creditUrl": "https://bg3.wiki/wiki/Gold_Key_(Elaborate_Reliquary)",
      "sheet": "object",
      "tile": 4
    },
    {
      "title": "Elaborate Reliquary",
      "label": "Pod room · X 7, Y −361",
      "caption": "Use the Gold Key on the chest in the same room as Shadowheart.",
      "stop": 3,
      "creditUrl": "https://bg3.wiki/wiki/Elaborate_Reliquary",
      "sheet": "object",
      "tile": 5
    },
    {
      "title": "Dark Mind",
      "label": "Pod room · Optional",
      "caption": "Look on the table near Shadowheart. The jar is optional and has no role in the rescue.",
      "stop": 3,
      "creditUrl": "https://bg3.wiki/wiki/Dark_Mind",
      "sheet": "object",
      "tile": 6
    },
    {
      "title": "Slave Mind",
      "label": "Eastern chamber · Optional",
      "caption": "Search the floor near the dead thrall while looking for the rune.",
      "stop": 3,
      "creditUrl": "https://bg3.wiki/wiki/Slave_Mind",
      "sheet": "object",
      "tile": 7
    },
    {
      "title": "Everburn Blade",
      "label": "Uncommon greatsword",
      "caption": "2d6 slashing + Strength modifier and 1d4 fire. Try Command → Drop on Zhalk and pick it up before connecting the transponder.",
      "stop": 4,
      "creditUrl": "https://bg3.wiki/wiki/Everburn_Blade",
      "sheet": "object",
      "tile": 8
    }
  ],
  "sources": [
    [
      "BG3 Wiki · The Nautiloid",
      "https://bg3.wiki/wiki/Nautiloid"
    ],
    [
      "BG3 Wiki · Gold Key",
      "https://bg3.wiki/wiki/Gold_Key_(Elaborate_Reliquary)"
    ],
    [
      "BG3 Wiki · Eldritch Rune",
      "https://bg3.wiki/wiki/Eldritch_Rune"
    ],
    [
      "BG3 Wiki · Githyanki Half Plate",
      "https://bg3.wiki/wiki/Githyanki_Half_Plate"
    ],
    [
      "BG3 Wiki · Escape the Nautiloid",
      "https://bg3.wiki/wiki/Escape_the_Nautiloid"
    ],
    [
      "BG3 Wiki · Freeing Shadowheart",
      "https://bg3.wiki/wiki/Rescue_the_Illithid%27s_Captive"
    ],
    [
      "BG3 Wiki · Everburn Blade",
      "https://bg3.wiki/wiki/Everburn_Blade"
    ],
    [
      "BG3 Wiki · Us",
      "https://bg3.wiki/wiki/Us"
    ]
  ]
};
