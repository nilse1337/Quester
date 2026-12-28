// Where to get quest items that the monster drop tables do not cover, kept by hand (checked December 2026).
// Sources: https://www.hidden-street.net/classic, https://henesys.gg and https://ms-classic.com/guides/arcforge-guide.
//
//   itemId -> one of
//     { how, maps: { mapId: n } }  collect it on these maps; n = how many objects stand there (null: not known).
//                                  These maps become a stop in the route.
//     { mobs: [mobId] }            dropped by these monsters, drop rate not known
//     { how, at: [mapId] }         buy or craft it, or get it another way; shown, but not a stop in the route
const PERION = "010004000", ELLINIA = "010002000", KERNING = "010003000", SLEEPYWOOD = "010005000", HENESYS_MARKET = "010001040";

const smithing = (lv, ore) => ({ how: `craft with Silas Irons: Smithing level ${lv}, 5× ${ore} Ore`, at: [PERION] });
const arcforge = (lv, ore) => ({ how: `craft with Chrishrama: Arcforge level ${lv}, 1× ${ore} Ore`, at: [SLEEPYWOOD] });
const jumpQuest = (map, what, entrance) => ({ how: `jump quest: click ${what} at the end, enter through ${entrance}`, maps: { [map]: null } });

const WOODEN_BOX = {
  how: "break Wooden Boxes",
  maps: {
    "000001010": 6, // Amherst
    "000001000": 5, // The Field West of Amherst
    "000001014": 3, // Snail Field of Flowers
    "000001012": 2, // Amherst Townstreet
    "000001011": 2, // Amherst Weapon Store
    "000001013": 1, // Amherst Department Store
  },
};
const STUMP = { mobs: ["6"] }, SLIME = { mobs: ["7"] }, PIG = { mobs: ["8"] }, ORANGE_MUSHROOM = { mobs: ["9"] }, OCTOPUS = { mobs: ["12"] };

export const GATHER = {
  // ---- break objects ----
  4031003: WOODEN_BOX, // Rusty Screw
  4031004: WOODEN_BOX, // Old Wooden Board
  4031012: {
    // Witchgrass Leaf
    how: "break Witch's Herbs (stand on the left side, 3 hits)",
    maps: {
      "010003093": 10, // Dangerous Croko I
      "010003094": 10, // Dangerous Croko II
      "010003096": 10, // Monkey Swamp II
      "010003097": 9, // Monkey Swamp III
      "010003091": 9, // The Swamp of Despair II
      "010003095": 8, // Monkey Swamp I
      "010003092": 8, // The Swamp of Despair III
      "010003090": 4, // The Swamp of Despair I
    },
  },
  4000061: {
    // Coconut
    how: "break Coconuts",
    maps: {
      "010007040": 23, // Hot Sand
      "010007010": 16, // A Look-Out Shed Around the Beach
      "010007030": 16, // Lorang and Clang
      "010007031": 13, // Clang and Lorang
      "010007020": 13, // Lorang Lorang
      "010007021": 11, // Lorang Lorang Lorang
    },
  },
  4031072: {
    // Plant Sample
    how: "break the large plants (4 hits)",
    maps: {
      "010002070": 24, // The Forest North of Ellinia
      "010002050": null, // The Field Up North of Ellinia
      "010002060": null, // The Tree That Grew I
      "010002061": null, // The Tree That Grew II
      "010002062": null, // The Tree That Grew III
    },
  },
  4031189: {
    // Glowing Pollen
    how: "break glowing flowers",
    maps: {
      "010006020": null, // Primeval Forest II
      "010006040": null, // Forgotten Entrance I
      "010006072": null, // The Faded Canopy
      "010006022": null, // Hanging Gardens of Rot
    },
  },

  // ---- jump quests ----
  4031025: jumpQuest("010002041", "the pile of flowers", "Shane in Ellinia"), // Pink Anthurium
  4031026: jumpQuest("010002044", "the pile of herbs", "Shane in Ellinia"), // Double-Rooted Red Ginseng
  4031042: jumpQuest("010005041", "the pile of pink flowers", "the Mysterious Statue in Sleepywood"), // Pink Viola
  4031043: jumpQuest("010005043", "the pile of blue flowers", "the Mysterious Statue in Sleepywood"), // Blue Viola
  4031044: jumpQuest("010005046", "the pile of white flowers", "the Mysterious Statue in Sleepywood"), // White Viola
  4031039: jumpQuest("010003102", "the Treasure Chest", "The Ticket Gate in the Subway Ticketing Booth"), // Shumi's Coin
  4031040: jumpQuest("010003105", "the Treasure Chest", "The Ticket Gate in the Subway Ticketing Booth"), // Shumi's Roll of Cash
  4031041: jumpQuest("010003109", "the Treasure Chest", "The Ticket Gate in the Subway Ticketing Booth"), // Shumi's Sack of Cash

  // ---- monsters that are missing in the drop tables ----
  4031049: STUMP, 4031052: STUMP, 4031055: STUMP, 4031058: STUMP, 4031061: STUMP, // Omok Table
  4031050: SLIME, 4031053: SLIME, // Omok Piece: Slime
  4031056: PIG, 4031062: PIG, // Omok Piece: Pig
  4031057: ORANGE_MUSHROOM, 4031060: ORANGE_MUSHROOM, // Omok Piece: Mushroom
  4031059: OCTOPUS, 4031063: OCTOPUS, // Omok Piece: Octopus
  4031143: { mobs: ["56"] }, // Alston's Ledger Page: Golden Stirge
  4031122: { mobs: ["700000"] }, // Torn Note: Mushmom
  4031123: { mobs: ["48", "49"] }, // Athena Pierce's Box: Stone Golem, Dark Stone Golem
  4031131: { mobs: ["46"] }, // Encrypted Document: Croco
  4031133: { mobs: ["47"] }, // Ink of Truth: Malady
  4000067: { mobs: ["1001"] }, // Jr. Sentinel Shellpiece (Orbis): no source names the monster, taken from the item's name
  4000130: { mobs: ["1077"] }, // Cerebes Tooth: no source names the monster, taken from the item's name

  // ---- craft or buy ----
  4010100: smithing(1, "Bronze"),
  4010101: smithing(1, "Iron"),
  4010102: smithing(2, "Mithril"),
  4010103: smithing(3, "Adamantium"),
  4010106: smithing(3, "Gold"),
  4010104: smithing(4, "Silver"),
  4010105: smithing(5, "Orihalcon"),
  4020100: arcforge(1, "Garnet"),
  4020106: arcforge(2, "Topaz"),
  4020105: arcforge(3, "Sapphire"),
  4020107: arcforge(6, "Diamond"),
  4003007: { how: "craft with Francois: Tailoring level 1, 1× Animal Fur Bundle gives 10", at: [ELLINIA] }, // Spool of Thread
  4003006: { how: "craft with JM From tha Streetz: Leatherworking level 1, 5× Leather", at: [KERNING] }, // Processed Leather
  3010005: { how: "craft with JM From tha Streetz: Leatherworking level 5, 8× Processed Leather, 2× Iron Ingot, 5× Processed Cloth, 3× Red Dye, 20× Screw", at: [KERNING] }, // Red Chair
  1422003: { how: "craft with Mr. Thunder: Weaponcrafting level 5, 5× Iron Ingot, 2× Processed Wood, 15× Screw", at: [PERION] }, // Monkey Wrench
  3010002: { how: "craft with Vicious: Woodcrafting level 5, 10× Processed Wood, 5× Processed Cloth, 2× Red Dye, 1× Blue Dye, 20× Screw", at: [HENESYS_MARKET] }, // The Red Relaxer
  4010107: { how: "Arwen the Fairy makes it from one of each of the 7 ingots and 10,000 mesos", at: [ELLINIA] }, // Moon Rock
  4031033: { how: "Arwen the Fairy makes it from a Flaming Feather, a Moon Rock, a Black Crystal and 30,000 mesos", at: [ELLINIA] }, // Black Feather
  4003000: { how: "craft with Mr. Thunder: Weaponcrafting level 1, 1× Bronze Ingot and 1× Iron Ingot give 10", at: [PERION] }, // Screw
  4020109: { how: "Arwen the Fairy makes it from one of each of the 8 jewels, a Black Crystal and 15,000 mesos", at: [ELLINIA] }, // Star Rock
  2010001: { how: "buy in a department store (20 mesos)", at: ["010001042", "010002002", "010004002", "010000002"] }, // Apple
  2010002: { how: "buy in a department store (30 mesos)", at: ["010001042", "010002002", "010004002", "010000002"] }, // Egg
  2020000: { how: "buy from the 24 Hr Mobile Store (220 mesos)", at: ["010005070"] }, // Salad
  2022000: { how: "buy from the 24 Hr Mobile Store (1,120 mesos)", at: ["010005070"] }, // Pure Water
  4031188: { how: "party quest The Road Home: start at Moss Firefly, then take it from the Corrupted Bluebell at Zelya's house", at: ["010006003"] }, // Blackened Bluebell
};
