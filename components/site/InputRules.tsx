/**
 * D-058: early, site-wide email/phone input rules.
 *
 * Rendered as an inline script near the top of <body> (before the forms) so the capture-phase
 * listeners are active even before React hydrates - a visitor typing immediately after the page
 * appears still gets lowercase-only emails and a hard 10-digit phone cap with a small red warning.
 * Pure helpers for the same logic live in lib/input-rules.ts for unit tests.
 */

export const INPUT_RULES_SCRIPT = `(function () {
  var MAX = 10;
  var MSG = 'You are typing more than 10 digits.';
  var warnings = new WeakMap();
  var lastAccepted = new WeakMap();
  var desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var setter = desc && desc.set;
  function setNative(el, v) { if (setter) setter.call(el, v); else el.value = v; }
  function digitCount(v) { var m = v.match(/\\d/g); return m ? m.length : 0; }
  function isPhone(el) { return el.type === 'tel' || el.name.toLowerCase() === 'phone' || /phone/i.test(el.id) || el.autocomplete === 'tel'; }
  function isEmail(el) { return el.type === 'email' || el.name.toLowerCase() === 'email' || /email/i.test(el.id) || el.autocomplete === 'email'; }
  function showWarn(el) {
    var node = warnings.get(el);
    if (!node || !node.isConnected) {
      node = document.createElement('p');
      node.setAttribute('role', 'alert');
      node.setAttribute('data-phone-limit-warning', '1');
      node.className = 'mt-1 text-xs font-semibold';
      node.style.color = '#ef4444';
      node.textContent = MSG;
      el.insertAdjacentElement('afterend', node);
      warnings.set(el, node);
    }
    node.hidden = false;
  }
  function clearWarn(el) { var node = warnings.get(el); if (node) node.hidden = true; }
  function dispatchInsert(el, text) {
    if (!text) return;
    var start = el.selectionStart == null ? el.value.length : el.selectionStart;
    var end = el.selectionEnd == null ? start : el.selectionEnd;
    setNative(el, el.value.slice(0, start) + text + el.value.slice(end));
    var caret = start + text.length;
    if (el.selectionStart != null) el.setSelectionRange(caret, caret);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
  }
  var INSERT_TYPES = { insertText: 1, insertFromPaste: 1, insertFromDrop: 1, insertReplacementText: 1 };
  document.addEventListener('beforeinput', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly) return;
    if (!e.data || !INSERT_TYPES[e.inputType || '']) return;
    if (isPhone(el)) {
      var start = el.selectionStart == null ? el.value.length : el.selectionStart;
      var end = el.selectionEnd == null ? start : el.selectionEnd;
      var incomingDigits = e.data.replace(/\\D/g, '');
      var remaining = Math.max(0, MAX - digitCount(el.value.slice(0, start) + el.value.slice(end)));
      var allowed = incomingDigits.slice(0, remaining);
      var blocked = incomingDigits.length > remaining;
      var dropped = /[^\\d]/.test(e.data);
      if (blocked || dropped) {
        e.preventDefault();
        if (allowed) dispatchInsert(el, allowed);
        if (blocked) showWarn(el);
      }
    }
    // Email fields: let the browser type normally and lowercase in the capture-phase input listener
    // below, before React's bubble-phase onChange sees the value. Chrome does not expose
    // selectionStart on <input type="email">, so preventing default would break the caret.
  }, true);
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly) return;
    if (isEmail(el) && /[A-Z]/.test(el.value)) {
      var s = el.selectionStart;
      var en = el.selectionEnd;
      setNative(el, el.value.toLowerCase());
      if (s != null) el.setSelectionRange(s, en == null ? s : en);
      return;
    }
    if (isPhone(el)) {
      if (digitCount(el.value) > MAX) {
        var prev = lastAccepted.get(el);
        var restored = prev !== undefined && digitCount(prev) <= MAX ? prev : el.value.replace(/\\D/g, '').slice(0, MAX);
        setNative(el, restored);
        if (el.selectionStart != null) el.setSelectionRange(restored.length, restored.length);
        showWarn(el);
        return;
      }
      lastAccepted.set(el, el.value);
      clearWarn(el);
    }
  }, true);
})();`;

export default function InputRules() {
  // eslint-disable-next-line react/no-danger
  return <script dangerouslySetInnerHTML={{ __html: INPUT_RULES_SCRIPT }} />;
}
