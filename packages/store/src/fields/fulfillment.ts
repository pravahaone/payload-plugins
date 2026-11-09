import type { Field } from 'payload'

import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import { fulfillmentMethodOptions, fulfillmentStatusOptions } from './options'

/**
 * The customer's choice at checkout: collected at
 * a location that offers pickup, or shipped to the address the document
 * carries; and the contact phone, required for a shipment and optional
 * for a pickup. Carried by the transaction that opens the payment and by
 * the order it becomes. A site without locations ships only (`places`).
 */
export const fulfillmentChoiceFields = ({
  places,
}: {
  places: boolean
}): Field[] => [
  {
    name: 'fulfillmentMethod',
    type: 'select',
    defaultValue: 'ship',
    required: true,
    options: fulfillmentMethodOptions().filter(
      (option) => places || option.value !== 'pickup',
    ),
    admin: {
      description: tr('store:fulfillment.methodDescription'),
    },
  },
  ...(places
    ? [
        {
          name: 'pickupLocation',
          type: 'relationship',
          relationTo: LOCATIONS_SLUG,
          filterOptions: {
            offersPickup: { equals: true },
          },
          admin: {
            condition: (data) => data?.fulfillmentMethod === 'pickup',
            description: tr('store:fulfillment.pickupLocationDescription'),
          },
        } satisfies Field,
      ]
    : []),
  {
    name: 'contactPhone',
    type: 'text',
    admin: {
      description: tr('store:fulfillment.contactPhoneDescription'),
    },
  },
]

/**
 * The fulfillment of an order: the customer's choice, and what staff
 * record when they fulfill it by hand (collected, or shipped with an
 * optional tracking reference), which is what mails the customer.
 */
export const fulfillmentFields = ({ places }: { places: boolean }): Field[] => [
  ...fulfillmentChoiceFields({ places }),
  {
    name: 'fulfillment',
    type: 'group',
    admin: {
      description: tr('store:fulfillment.groupDescription'),
    },
    fields: [
      {
        name: 'status',
        type: 'select',
        defaultValue: 'pending',
        required: true,
        options: fulfillmentStatusOptions(),
      },
      {
        name: 'trackingReference',
        type: 'text',
        admin: {
          condition: (_data, siblingData) => siblingData?.status === 'shipped',
          description: tr('store:fulfillment.trackingReferenceDescription'),
        },
      },
      {
        name: 'fulfilledAt',
        type: 'date',
        admin: {
          description: tr('store:fulfillment.statusAtDescription'),
          readOnly: true,
        },
      },
    ],
  },
]
