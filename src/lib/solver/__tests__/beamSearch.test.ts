import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { solveScoresheet } from "../beamSearch";
import { exportPgn, mergeHeaders, parseRawMovesText } from "../pgnExport";

describe("Deterministic Chess Solver (Beam Search)", () => {
  it("resolves ambiguous SAN (Nbd2 vs Nfd2 / Ngf3 vs Ndf3) using later moves", () => {
    // 1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. d4 exd4 5. Nxd4 Bb4 6. Nxc6 bxc6 7. Bd3 d5 8. exd5 cxd5
    // Let's construct a clean position where two knights can both reach d2 or e2, e.g.:
    // 1. Nf3 d5 2. Nc3 Nf6 3. d3 Nc6 4. e4 e5 5. Nd2 (wait: both Nf3 and Nc3? No, Nc3 can't go to d2; Ng1->f3->d2, Nb1->c3->e2 vs Nf3->d2)
    // Better: 1. e4 e5 2. Nf3 Nc6 3. d4 d6 4. Nc3 Nf6 5. Bb5 Bd7 6. O-O Be7 7. Re1 O-O 8. Ne2?
    // Even cleaner: 1. Nc3 e5 2. Nf3 Nc6 3. e3 d5 4. Bb5 Bd6 5. Ne2 (c3->e2) vs (f3->d4).
    // Two knights reaching e2: Nc3 and Ng1!
    // 1. e3 e5 2. Nc3 d5 3. Ne2 (ambiguous between Nge2 and Nce2!)
    // Move 4: 4. Ng3 (only Nge2->g3 or Nce2->g3? Wait: after 3. Nge2, Nc3 is still on c3! So 4. Nxd5 is ONLY legal if Nc3 stayed on c3!)
    const sheet = parseRawMovesText("1. e3 e5 2. Nc3 d5 3. Ne2 Nf6 4. Nxd5");
    const solved = solveScoresheet(sheet.plies);

    expect(solved.plies[4].san).toBe("Nge2");
    expect(solved.plies[6].san).toBe("Nxd5");
    expect(solved.ambiguousCount).toBe(0);
  });

  it("repairs a player/OCR typo (e4 instead of e6) using lookahead", () => {
    // Black plays French Defense: 1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7
    // Suppose Black accidentally wrote "e4" instead of "e6" on move 1!
    const sheet = parseRawMovesText("1. e4 e4 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7");
    const solved = solveScoresheet(sheet.plies);

    expect(solved.plies[1].san).toBe("e6");
    expect(solved.plies[1].status).toBe("auto_fixed");
    expect(solved.plies[3].san).toBe("d5");
    expect(solved.plies[7].san).toBe("Nfd7");
  });

  it("deduces an illegible blank move from subsequent moves", () => {
    // 1. e4 e5 2. ? Nc6 3. Nxe5 (White's move 2 MUST be Nf3!)
    const sheet = parseRawMovesText("1. e4 e5 2. ? Nc6 3. Nxe5");
    const solved = solveScoresheet(sheet.plies);

    expect(solved.plies[2].san).toBe("Nf3");
    expect(solved.plies[4].san).toBe("Nxe5");
  });

  it("flags true unresolved ambiguity when both branches stay legal to the end", () => {
    // 1. e3 e5 2. Nc3 d5 3. Ne2 (no subsequent move distinguishes Nge2 vs Nce2)
    const sheet = parseRawMovesText("1. e3 e5 2. Nc3 d5 3. Ne2");
    const solved = solveScoresheet(sheet.plies);

    expect(solved.plies[4].status).toBe("ambiguous");
    const surviving = solved.plies[4].candidates
      .filter((c) => c.survivesToEnd)
      .map((c) => c.san)
      .sort();
    expect(surviving).toEqual(["Nce2", "Nge2"]);

    // Locking Nce2 resolves the ambiguity cleanly
    const locked = new Map<number, string>([[4, "Nce2"]]);
    const reSolved = solveScoresheet(sheet.plies, locked);
    expect(reSolved.plies[4].san).toBe("Nce2");
    expect(reSolved.plies[4].status).toBe("locked");
    expect(reSolved.ambiguousCount).toBe(0);
  });

  it("solves the user's real 51-move handwritten scoresheet photo cleanly and exports valid PGN", () => {
    // Raw noisy transcription matching PXL_20261117_101719604.jpg
    const rawGame = `
      1. e4 e5
      2. nf3 nf6
      3. Bc4 Nxe4
      4. Qe2 Nf6
      5. Qxe5+ Be7
      6. Ng5 0-0
      7. d3 d6
      8. 2g3 Bg4
      9. Bf4 l5
      10. Bb3 Bb4+
      11. Nc3 Qe8+
      12. Kf1 Dxc3
      13. bxc3 Qe2+
      14. Kg1 Re8
      15. f3 Bh5
      16. Re1 Qe7
      17. Rxe7 Rxe7
      18. h3 h6
      19. Kh2 hxg5
      20. Bxg5 Nc6
      21. Bxd5 Ne5
      22. d4 N96
      23. Bxf6 9xf6
      24. Re1 Rxe1
      25. Qxe1 Kf8
      26. Bxb7 Rb8
      27. Bc6 Rb2
      28. Qe8+ Kg7
      29. Bd5 Kh6
      30. Qe3+ Kg7
      31. Qe8 Kh6
      32. Kg3 c5
      33. Bxf7 Rxc2
      34. Bxg6 Bxg6
      35. Qd8 Rxc3
      36. Kg4 cxd4
      37. Qh8 Bh7
      38. Qxf6+ Bg6
      39. Qxd4 Rd3
      40. Qxa7 Bh5+
      41. Kg3 Re8
      42. a4 Rg8+
      43. Kh2 Rg7
      44. Qe3+ Rg5
      45. h4 Kg6
      46. Qxg5+ Kf7
      47. Qxh5+ Ke7
      48. Qg6 Kd7
      49. Qf6 Kc7
      50. Qe6 Kd8
      51. Qe7
    `;

    const sheet = parseRawMovesText(rawGame);
    const solved = solveScoresheet(sheet.plies);

    expect(solved.stoppedEarlyAtPly).toBeUndefined();
    expect(solved.plies.length).toBe(101); // 50 full moves + 51. Qe7

    // Verify key noisy handwriting repairs:
    expect(solved.plies[14].san).toBe("Qg3");   // 8. 2g3 -> Qg3
    expect(solved.plies[17].san).toBe("d5");    // 9... l5 -> d5
    expect(solved.plies[23].san).toBe("Bxc3");  // 12... Dxc3 -> Bxc3
    expect(solved.plies[43].san).toBe("Ng6");   // 22... N96 -> Ng6
    expect(solved.plies[45].san).toBe("gxf6");  // 23... 9xf6 -> gxf6
    expect(solved.plies[100].san).toBe("Qe7+"); // 51. Qe7+ (check!)

    // Verify exported PGN round-trips cleanly in chess.js (Lichess-compatible)
    const pgn = exportPgn(
      mergeHeaders({ event: "Home", result: "1-0" }),
      solved
    );
    const verify = new Chess();
    expect(() => verify.loadPgn(pgn)).not.toThrow();
    expect(verify.history().length).toBe(101);
  });
});
