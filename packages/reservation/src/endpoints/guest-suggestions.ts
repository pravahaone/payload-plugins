import type { Endpoint } from 'payload'

import { getGuestSuggestions } from '../server/get-guest-suggestions'

/**
 * The `GET /api/registrations/guest-suggestions` endpoint: the people the
 * signed-in member may add to a registration or a stay (`getGuestSuggestions`);
 * none for a visitor.
 */
export const guestSuggestionsEndpoint: Endpoint = {
  method: 'get',
  path: '/guest-suggestions',
  handler: async (req) =>
    // answer: names the member gave, and related people the app shows them
    Response.json({ people: await getGuestSuggestions(req) }),
}
