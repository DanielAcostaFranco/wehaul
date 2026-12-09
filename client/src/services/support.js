// Help content for the Support tab, and the demo chat's automatic replies.
// There is no live agent: the chat answers from these topics.

export const FAQ_SECTIONS = [
  { id: 'requests', title: 'Requesting a haul', roles: ['customer'], items: [
    ['What can I move with WeHaul?', 'Furniture, appliances, mattresses, boxes — anything bulky that fits a Cargo SUV, a pickup truck, or a van or trailer.'],
    ['How is the price calculated?', 'You see an upfront price before you request. It uses the vehicle, the driving distance and drive time, plus $5 per flight of stairs without an elevator and $20 if you want help loading.'],
    ['How do I set the exact pickup spot?', 'After you enter both addresses, WeHaul shows a map for each stop. Move the map until the pin is exactly where the driver should park, then confirm.'],
    ['Can I add photos of my items?', 'Yes, up to 5 photos per request. They help the driver know what fits.'],
  ] },
  { id: 'payments', title: 'Payments', roles: ['customer'], items: [
    ['Will WeHaul charge my card?', 'No. Payments are simulated in this version. You can save test cards in Account › Payment, but no real money ever moves.'],
    ['Which card numbers can I use?', 'Test numbers only, like 4242 4242 4242 4242 (Visa) or 5555 5555 5555 4444 (Mastercard). Never enter a real card. WeHaul only keeps the brand and last 4 digits.'],
    ['When am I charged?', 'On delivery. Until then the trip shows "Not charged yet".'],
    ['Can I cancel?', 'Yes. Cancelling is free until your driver starts driving to the pickup. After that a $10 fee applies (simulated). Once your items are picked up the trip can no longer be cancelled.'],
  ] },
  { id: 'driving', title: 'Driving with WeHaul', roles: ['driver'], items: [
    ['How do I get jobs?', 'Go online from your Overview. Requests inside your work area that match one of your vehicles appear in Job requests.'],
    ['How much do I earn?', 'You keep 80% of what the customer pays. Earnings are simulated in this version.'],
    ['Can I drop a job I accepted?', 'Yes, until you confirm the pickup. Use "I can’t do this job" and it goes back to other drivers.'],
    ['Why can’t the customer see me on the map?', 'Allow location for WeHaul in your browser or phone settings. Your position is only shared during an active job.'],
  ] },
  { id: 'account', title: 'Your account', roles: ['customer', 'driver'], items: [
    ['How do I change my phone number?', 'Go to Account › Phone and confirm the new number with the code we email you.'],
    ['How do I turn on notifications?', 'Go to Account › Notifications. On iPhone, add WeHaul to your Home Screen first.'],
    ['How do I delete my account?', 'Account › Delete account. Your personal data is erased; past trips stay without your name for the other person’s records.'],
  ] },
];

const REPLIES = [
  { keys: ['cancel', 'cancelar', 'refund', 'reembolso'], text: 'You can cancel from the trip details. It’s free until your driver starts driving to the pickup; after that a $10 fee applies (simulated, no real charge).' },
  { keys: ['card', 'tarjeta', 'pay', 'pago', 'charge', 'cobr'], text: 'Payments are simulated. Add a test card in Account › Payment (for example 4242 4242 4242 4242). The trip is “charged” on delivery, but no real money moves.' },
  { keys: ['price', 'precio', 'cost', 'cuanto', 'cuánto', 'expensive'], text: 'Prices are upfront: vehicle + distance + drive time, plus $5 per flight of stairs and $20 for loading help. You always see the total before requesting.' },
  { keys: ['late', 'driver', 'chofer', 'conductor', 'where', 'donde', 'dónde'], text: 'Open your trip to see the driver’s live location and ETA. You can also call or text them from the trip once they’re on the way.' },
  { keys: ['damage', 'broken', 'daño', 'roto', 'lost', 'missing'], text: 'Sorry about that. Tell us the trip and what happened, with a photo if you can. In this demo version the report isn’t sent to a real team.' },
  { keys: ['address', 'direcci', 'pickup', 'pin', 'map', 'mapa'], text: 'After entering both addresses you confirm each spot on a map. Already requested? Cancel while it’s free and request again with the right spot.' },
  { keys: ['earn', 'gana', 'job', 'trabajo', 'online'], text: 'Drivers keep 80% of each trip. Go online from your Overview to see job requests near you.' },
  { keys: ['hello', 'hi', 'hola', 'hey'], text: 'Hi! What can I help you with today?' },
];

export const QUICK_REPLIES = ['Cancel a trip', 'Payment question', 'Where is my driver?', 'Report damage'];

export function supportReply(message) {
  const text = message.toLowerCase();
  const match = REPLIES.find((reply) => reply.keys.some((key) => text.includes(key)));
  return match?.text || 'Thanks for your message! This is a demo chat, so a real agent won’t reply. Try the questions above, or ask about cancelling, payments, prices or your driver.';
}
