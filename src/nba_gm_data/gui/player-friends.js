// PLAYER-FRIENDS (2026-12-13): a player's friends, from seasons played together (player_friends.py). The player
// page's header names up to three and, for a player who has asked out, where he wants to go; free agency shows the
// team his friends pull him toward and marks a player with a friend on your roster.
(function () {
  const esc = (value) => (typeof escapeHtml === "function" ? escapeHtml(value) : String(value ?? ""));
  const attr = (value) => (typeof escapeAttr === "function" ? escapeAttr(value) : String(value ?? ""));
  const SHOWN = 3;

  function friendTitle(friend) {
    return `${friend.close ? "Close friend" : "Friend"}: ${friend.history}${friend.team_abbrev ? "" : " · a free agent"}`;
  }

  function headLines(detail) {
    const friends = Array.isArray(detail?.friends) ? detail.friends.slice(0, SHOWN) : [];
    const list = friends.map((friend) => `<button type="button" class="player-friend${friend.close ? " is-close" : ""}" data-dashboard-player-card="${attr(friend.id)}" title="${attr(friendTitle(friend))}">${esc(friend.name)}<small>${esc(friend.team_abbrev || "FA")}</small></button>`).join("");
    const friendsLine = list ? `<p class="player-draft-details player-friends"><span>Friends</span> ${list}</p>` : "";
    const wishLine = detail?.wish?.text ? `<p class="player-draft-details player-wish">Wants a trade to ${esc(detail.wish.text)}</p>` : "";
    return friendsLine + wishLine;
  }

  // Free agency's "Friends" line under a player.
  function freeAgencyLine(player) {
    const friends = Array.isArray(player?.friends) ? player.friends : [];
    if (!friends.length) return "<small>None in the league</small>";
    const lean = player.friend_lean;
    const others = friends.filter((friend) => !lean || friend.team_abbrev !== lean.team_abbrev)
      .map((friend) => `${esc(friend.name)} ${friend.team_abbrev ? esc(friend.team_abbrev) : "(free agent)"}`);
    const leanText = lean ? `<b>${esc(lean.team_abbrev)}</b><small>leans there: ${esc((lean.friends || []).join(", "))}${others.length ? ` · also ${others.join(", ")}` : ""}</small>` : "";
    return leanText || `<small>${others.join(", ")}</small>`;
  }

  // A heart after his name when a friend of his plays for you (he leans your way).
  function freeAgencyMark(player) {
    const yours = (player?.friends || []).filter((friend) => friend.yours);
    if (!yours.length || typeof globalThis.playerTiesMarkup !== "function") return "";
    const names = yours.map((friend) => friend.name).join(" and ");
    return globalThis.playerTiesMarkup([{ kind: "good", text: `Friends with ${names} on your roster: he leans your way` }]);
  }

  globalThis.PlayerFriends = { headLines, freeAgencyLine, freeAgencyMark };
})();
