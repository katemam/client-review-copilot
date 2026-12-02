/** Whether the guided tour is running, shared through the document so any component can check it. */
const ATTR = "data-tour-active";

export const setTourActive = (on: boolean) => {
  if (on) document.documentElement.setAttribute(ATTR, "");
  else document.documentElement.removeAttribute(ATTR);
};

export const tourActive = () => typeof document !== "undefined" && document.documentElement.hasAttribute(ATTR);
