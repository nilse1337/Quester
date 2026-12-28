// Quest items that no monster drops: you get them by breaking objects on the map.
// The scraped drop tables only cover monsters, so these are kept by hand (each source checked December 2026).
//   itemId -> { from: object to break, tip?: how to break it, maps: { mapId: how many stand there } }
const WOODEN_BOX = {
  from: "Wooden Box",
  maps: {
    "000001010": 6, // Amherst
    "000001000": 5, // The Field West of Amherst
    "000001014": 3, // Snail Field of Flowers
    "000001012": 2, // Amherst Townstreet
    "000001011": 2, // Amherst Weapon Store
    "000001013": 1, // Amherst Department Store
  },
};

export const GATHER = {
  // Witchgrass Leaf — https://henesys.gg/items/witchgrass-leaf, https://meowdb.com/msclassic/item-db/450
  4031012: {
    from: "Witch's Herb",
    tip: "stand on its left side, 3 hits",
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
  // Coconut — https://henesys.gg/items/coconut
  4000061: {
    from: "Coconut",
    maps: {
      "010007040": 23, // Hot Sand
      "010007010": 16, // A Look-Out Shed Around the Beach
      "010007030": 16, // Lorang and Clang
      "010007031": 13, // Clang and Lorang
      "010007020": 13, // Lorang Lorang
      "010007021": 11, // Lorang Lorang Lorang
    },
  },
  4031003: WOODEN_BOX, // Rusty Screw — https://henesys.gg/items/rusty-screw
  4031004: WOODEN_BOX, // Old Wooden Board — https://henesys.gg/items/old-wooden-board
};
