import type { Endpoint } from 'payload'

import { guestSuggestions } from '../server/guest-suggestions'

/**
 * `GET /api/registrations/guest-suggestions`: the people the signed-in member may
 * add to a registration or a stay (`guestSuggestions`); none for a visitor.
 */
export const guestSuggestionsEndpoint: Endpoint = {
  method: 'get',
  path: '/guest-suggestions',
  handler: async (req) =>
    // answer: names the member gave, and related people the app shows them
    Response.json({ people: await guestSuggestions(req) }),
}
