new EventSource("/events").onmessage = (event) => {
  document.body.textContent = event.data;
};
