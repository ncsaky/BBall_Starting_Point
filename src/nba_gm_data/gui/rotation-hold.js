// Pass 3 (Dec 14), worker R3: the two small decisions behind "the rotation chart holds still" and "Click to scroll
// means only that", kept free of the page so they can be tested alone.
//  - wheelPlan: what one wheel event does while the chart holds the wheel (home-depth.js).
//  - veilFor: which area the "Click to scroll" veil covers for a pointer position (card-pages.js).
(function (root) {
  // A swipe is one gesture while its events come less than this far apart (a finger, then the inertial tail after it
  // lifts). Its direction is decided by its first events and kept to the end, so a tail that wobbles sideways while
  // you scroll down never nudges the strip.
  const GESTURE_GAP = 160;

  // held: the chart has the wheel. overBody: the pointer is over the chart's scrolling part (the browser may scroll
  // it itself). fits: nothing to scroll up and down. lock: the previous event's {axis, at} (or null).
  // Returns {handle, prevent, scrollBy, lock}: handle = this event is the chart's (stop it reaching the strip);
  // prevent = cancel the browser's own scroll; scrollBy = pixels to move the chart's body by hand.
  function wheelPlan({held, overBody, fits, dx = 0, dy = 0, lock = null, now = 0, zoom = false}) {
    if (!held || zoom) return {handle: false, prevent: false, scrollBy: 0, lock};
    let next = lock;
    if (!lock || now - lock.at > GESTURE_GAP || now < lock.at) {
      const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      next = {axis: dx === 0 && dy === 0 ? (lock?.axis || "y") : axis, at: now};
    } else {
      next = {axis: lock.axis, at: now};
    }
    // Sideways, or nothing to scroll: the chart still keeps the event, so the strip never moves while it holds the wheel.
    if (next.axis === "x" || fits) return {handle: true, prevent: true, scrollBy: 0, lock: next};
    // Straight up and down over the body: the browser's own smooth scroll is best.
    if (overBody && dx === 0) return {handle: true, prevent: false, scrollBy: 0, lock: next};
    return {handle: true, prevent: true, scrollBy: dy, lock: next};
  }

  // area: what the pointer's own element is waiting inside (null when none); direct: that element acts on its first
  // press (a slider, a box, a menu, a contract figure); over: the area the veil is up on now; inside: the pointer is
  // within over's box. While the veil is up its area ignores the pointer (so nothing under it lights up or shows a
  // tip), and the pointer's element is then the area's parent: the veil stays for as long as the pointer is inside.
  function veilFor({area = null, direct = false, over = null, inside = false}) {
    if (direct) return null;
    if (area) return area;
    return over && inside ? over : null;
  }

  root.RotationHold = Object.freeze({GESTURE_GAP, wheelPlan, veilFor});
  if (typeof module !== "undefined" && module.exports) module.exports = root.RotationHold;
})(typeof globalThis !== "undefined" ? globalThis : this);
