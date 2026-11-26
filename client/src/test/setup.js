// Adds DOM matchers such as toBeInTheDocument() / toHaveAttribute() to Vitest's expect.
import '@testing-library/jest-dom/vitest';

// jsdom hides [popover] elements but does not implement the Popover API that real browsers have.
// This minimal stand-in shows/hides them and honours `popovertarget` buttons.
if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.showPopover) {
  const setOpen = (element, open) => {
    element.style.display = open ? 'block' : '';
    element.toggleAttribute('data-popover-open', open);
    const event = new Event('toggle');
    event.newState = open ? 'open' : 'closed';
    element.dispatchEvent(event);
  };
  HTMLElement.prototype.showPopover = function showPopover() {
    setOpen(this, true);
  };
  HTMLElement.prototype.hidePopover = function hidePopover() {
    setOpen(this, false);
  };
  document.addEventListener('click', (event) => {
    const invoker = event.target.closest?.('[popovertarget]');
    const popover = invoker && document.getElementById(invoker.getAttribute('popovertarget'));
    if (popover) setOpen(popover, !popover.hasAttribute('data-popover-open'));
  });
}

// jsdom does not implement <dialog>'s modal API yet; real browsers do. This minimal stand-in only
// toggles the `open` attribute so dialogs become visible/hidden in tests.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
