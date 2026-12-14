import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  store: {
    group: 'Ecommerce',
    'weightUnits.g': 'gramos',
    'weightUnits.oz': 'onzas',
    'weight.description':
      'En {{unit}}. El envío se cobra según el peso del carrito, así que un folleto y una colección de volúmenes pagan distinto.',
    'weight.overridesDescription':
      'En {{unit}}. Sustituye el peso del producto para esta variante; déjelo vacío para usar el del producto.',
    'products.categoriesDescription':
      'La taxonomía anidada a la que pertenece este producto.',
    'products.collectionsDescription':
      'Agrupaciones comerciales planas para páginas de destino (p. ej. “Ideas para regalar”), distintas de las categorías anidadas de arriba.',
    'products.isBundle': 'Este producto es un lote',
    'products.isBundleDescription':
      'Actívelo para formar este producto a partir de otros (p. ej. “Guías de campo: colección completa” a partir de sus 10 volúmenes, o “Lote de Año Nuevo” a partir de artículos sin relación). Los productos que lo componen siguen apareciendo y pudiéndose comprar por separado; comprar el lote no cambia sus existencias.',
    'products.bundleItem': 'Artículo del lote',
    'products.bundleItems': 'Artículos del lote',
    'products.bundleItemsDescription':
      'Los productos incluidos en este lote, y cuántos de cada uno.',
    'variants.detailDescription':
      'Detalle opcional propio de esta variante (p. ej. “Grande, con caja de regalo”); no se muestra si se deja en blanco.',
    'images.onePrimary': 'Solo una imagen puede marcarse como principal',
    'images.image': 'Imagen',
    'images.images': 'Imágenes',
    'images.description':
      'Marque como máximo una imagen como principal; la tienda usa la primera imagen si no hay ninguna marcada.',
    'images.primary': 'Principal',
    'sku.label': 'SKU',
    'sku.description':
      'Su propio código para este artículo, único en la tienda. Una importación de hoja de cálculo busca las filas por él, así que una importación actualiza este artículo en lugar de añadir otro.',
    'compareAtPrice.label': 'Precio de comparación',
    'compareAtPrice.description':
      'Un precio más alto que se muestra tachado junto al precio, para una oferta. Solo se muestra, nunca se cobra. En la unidad más pequeña de la moneda; déjelo vacío si no hay.',
    'identifiers.identifier': 'Identificador',
    'identifiers.identifiers': 'Identificadores',
    'identifiers.description':
      'Identificadores externos de este artículo (ISBN, UPC, ASIN, etc.). Añada todos los que correspondan.',
    'identifiers.labelDescription': 'Solo se muestra cuando el Tipo es “Otro”.',
    'identifiers.types.isbn': 'ISBN',
    'identifiers.types.upc': 'UPC',
    'identifiers.types.ean': 'EAN',
    'identifiers.types.asin': 'ASIN',
    'identifiers.types.gtin': 'GTIN',
    'identifiers.types.mpn': 'MPN',
    'identifiers.types.other': 'Otro',
    'scanCode.valueDescription':
      'Lo que lee un escáner de códigos de barras o QR para este artículo: normalmente uno de los identificadores de arriba, o un código interno. Déjelo en blanco si este artículo no está pensado para escanearse.',
    'scanCode.formats.qr': 'Código QR',
    'scanCode.formats.code128': 'Código de barras (Code 128)',
    'scanCode.formats.ean13': 'Código de barras (EAN-13)',
    'scanCode.formats.upcA': 'Código de barras (UPC-A)',
    'stock.locationStock': 'Existencias en la sede',
    'stock.stockByLocation': 'Existencias por sede',
    'stock.description':
      'Existencias disponibles en cada sede con recogida habilitada. Una sede que no figure en esta lista no se controla aquí en absoluto: considérela no disponible para recogida, no como cero existencias.',
    'stock.trackStock': 'Controlar existencias',
    'stock.trackStockDescription':
      'Si está marcado, se rechaza un pago por más de lo que tienen las sedes de abajo, y un pedido realizado reduce sus cantidades. Un pedido cancelado o vencido devuelve sus artículos. Si no está marcado, las cantidades son solo un registro.',
    'stock.orderDescription':
      'Lo que este pedido tomó de las existencias al realizarse, por sede. Se devuelve una vez si el pedido se cancela o vence.',
    'stock.returnedAtDescription':
      'Cuándo se devolvieron las existencias. Vacío mientras el pedido las retiene.',
    'productCollections.descriptionDescription':
      'Texto breve para la página de destino de esta colección; no es la descripción propia del producto.',
    'productCollections.heroImageDescription':
      'Imagen de cabecera opcional para la página de destino de esta colección.',
    'coupons.codeDescription':
      'Lo que escribe el cliente; las letras se guardan en mayúsculas.',
    'coupons.activeDescription':
      'Desmárquelo para detener el código sin eliminar su historial.',
    'coupons.kinds.percent': 'Porcentaje de descuento',
    'coupons.kinds.fixed': 'Importe fijo de descuento',
    'coupons.valueDescription':
      'Un porcentaje, o un importe en la unidad más pequeña de la moneda.',
    'coupons.maxRedemptionsDescription':
      'Cuántos pedidos pueden usar este código: 1 para una sola vez, un número, o vacío para sin límite.',
    'coupons.redemptionsDescription': 'Se cuenta cuando se confirma un pedido.',
    'coupons.validFromDescription':
      'Desde el inicio de este día en el reloj del sitio. Vacío: válido de inmediato.',
    'coupons.validUntilDescription':
      'Hasta el final de este día en el reloj del sitio. Vacío: nunca caduca.',
    'coupons.customerDescription':
      'Un descuento permanente para una cuenta: se aplica solo cuando esa cuenta finaliza la compra y nadie más puede introducirlo. Déjelo vacío para un código que cualquiera pueda introducir.',
    'storeSettings.tier': 'Tramo de descuento por volumen',
    'storeSettings.tiers': 'Tramos de descuento por volumen',
    'storeSettings.tiersDescription':
      'Un descuento en toda la tienda según el tamaño del pedido: el tramo más alto que alcanza el subtotal de un carrito se aplica a todo el pedido, una vez. Importes en la unidad más pequeña de la moneda.',
    'storeSettings.thresholdDescription':
      'Subtotal a partir del cual se aplica este tramo.',
    'storeSettings.rate': 'Tarifa de envío',
    'storeSettings.rates': 'Tarifas de envío',
    'storeSettings.ratesDescription':
      'Una tarifa por grupo de destino. Una tarifa que no indica países cubre todos los demás. El peso del carrito elige la franja; un carrito más pesado que la última franja no se puede enviar allí.',
    'storeSettings.rateLabelDescription':
      'Se muestra al cliente como línea de envío, p. ej. “Correo ordinario”.',
    'storeSettings.countriesDescription':
      'Los países que cubre esta tarifa. Déjelo vacío para la tarifa que cubre todos los demás países.',
    'storeSettings.freeAboveDescription':
      'El envío es gratuito cuando el subtotal con descuento alcanza este importe. Déjelo vacío para no ofrecer envío gratuito.',
    'storeSettings.band': 'Franja de peso',
    'storeSettings.bands': 'Franjas de peso',
    'storeSettings.bandsDescription':
      'Cada franja es un límite superior de peso en {{unit}} y un importe fijo.',
    'storeSettings.bandUpToDescription': 'Hasta esta cantidad de {{unit}}.',
    'storeSettings.taxRate': 'Tasa de impuestos',
    'storeSettings.taxRates': 'Tasas de impuestos',
    'storeSettings.taxRatesDescription':
      'Una tasa según el destino del pedido: el país y la región de la sede de recogida, o los de la dirección de envío, y según la clase de impuesto para los productos que nombran una. Los destinos sin coincidencia tributan al 0 %.',
    'storeSettings.pricesIncludeTaxDescription':
      'Márquelo si sus precios ya incluyen los impuestos, como es habitual donde los precios se muestran con IVA. Entonces el impuesto se saca de los precios para la línea de impuestos del pedido, en lugar de sumarse.',
    'storeSettings.taxClassDescription':
      'Vacío para la tasa general. Un código como reduced o zero hace de esta la tasa para los productos de esa clase de impuesto.',
    'products.taxClassDescription':
      'Vacío para la tasa general. Un código de las tasas de impuesto en los ajustes de la tienda, como reduced o zero, grava este producto con la tasa de esa clase, o con la tasa general donde el destino no tiene ninguna.',
    'storeSettings.regionDescription':
      'El código de un estado o una provincia, cuando el país lo requiere; déjelo vacío para todo el país.',
    'storeSettings.regionUnknown':
      'Esto no es el código de un estado o una provincia de este país.',
    'fulfillment.methods.ship': 'Envío a una dirección',
    'fulfillment.methods.pickup': 'Recogida en persona',
    'fulfillment.methodDescription':
      'Cómo llega este pedido al cliente, elegido al finalizar la compra: enviado a la dirección del pedido, o recogido en una sede.',
    'fulfillment.pickupLocationDescription':
      'Dónde recogerá el cliente este pedido. Solo se pueden elegir sedes con `offersPickup` activado.',
    'fulfillment.contactPhoneDescription':
      'Cómo contactar con el cliente sobre este pedido. Obligatorio para un envío; opcional para una recogida.',
    'fulfillment.noteDescription':
      'Lo que el comprador escribió a la tienda al pagar, tal como lo escribió.',
    'fulfillment.groupDescription':
      'Lo registra el personal a medida que avanza el pedido: listo para recoger, enviado o recogido. Cada paso envía un correo al cliente, y enviado o recogido cobra la retención.',
    'fulfillment.statuses.pending': 'Pendiente',
    'fulfillment.statuses.ready': 'Listo para recoger',
    'fulfillment.statuses.shipped': 'Enviado',
    'fulfillment.statuses.collected': 'Recogido',
    'fulfillment.trackingReferenceDescription':
      'La referencia del transportista, si la hay; va en el correo.',
    'fulfillment.statusAtDescription':
      'Se registra cuando el pedido se envía o se recoge.',
    'orders.changedSinceOpened':
      'Este pedido cambió desde que lo abrió. Vuelva a cargarlo e inténtelo de nuevo.',
    'orders.paymentStillOpen':
      'El pago de este pedido sigue retenido o pendiente. Cobre el pago, o cancele el pedido, antes de marcarlo como completado.',
    'orders.notPaid':
      'Este pedido no está pagado, así que no se puede marcar como completado. Podrá marcarse cuando el cliente vuelva a pagar; si no, cancélelo.',
    'orders.refundFirst':
      'Un pedido se marca como reembolsado cuando se reembolsa su pago, y el de este no lo está. Reembólselo desde el panel Reembolso, que marca el pedido, o cancele el pedido mientras esté pendiente.',
    'orders.refundBeforeCancel':
      'Se cobró dinero por este pedido, y cancelarlo aquí retendría el dinero. Devuélvalo primero: un pago con tarjeta desde el panel Reembolso, donde un reembolso total marca el pedido como reembolsado, y el dinero cobrado en el mostrador anulando el pago en el registro de pagos del pedido.',
    'orders.statusEnded':
      'Este pedido se canceló o se reembolsó, y eso no se puede deshacer: si se reactivara, se entregaría sin pagar. Haga un pedido nuevo.',
    'orders.noMoneyBehind':
      'No hay ningún pago retenido ni cobrado para este pedido, así que no se puede marcar como enviado ni recogido.',
    'orders.customerEmailDescription':
      'Adonde se envía el correo del pedido, salvo que esté vinculado a una cuenta, cuya propia dirección se usa.',
    'orders.customerNameDescription':
      'El nombre del comprador, tal como lo saluda el correo del pedido.',
    'orders.deviceTimezoneDescription':
      'La zona horaria del navegador desde el que se hizo el pedido, en la que se leen las horas de su correo cuando la cuenta del comprador no indica ninguna.',
    'orders.preferredLocaleDescription':
      'El idioma en que se hizo el pedido, en el que se escribe al comprador cuando su cuenta no indica ninguno.',
    'orders.termsAcceptedAtDescription':
      'Cuándo el comprador aceptó las condiciones de uso. Se establece automáticamente.',
    'orders.termsAcceptedVersionDescription':
      'La versión de las condiciones de uso que el comprador aceptó con este pedido. Vacío donde no había condiciones publicadas. Se establece automáticamente.',
    'orders.termsAcceptedVersionIdDescription':
      'El id de la versión publicada del texto de las condiciones que se aceptó. Se establece automáticamente.',
    'orders.shippingAddress': 'Dirección de envío',
    'lines.description':
      'Lo que se cobró, línea por línea, con los precios de la confirmación.',
    'lines.couponDescription': 'El cupón que canjeó una línea de cupón.',
    'lines.taxRateDescription': 'Porcentaje.',
    'lines.weightDescription': '{{unit}}, tal como se envió.',
    'payment.statuses.due': 'Pendiente: se paga al recogerlo',
    'payment.statuses.authorized': 'Autorizado: retenido, aún sin cobrar',
    'payment.statuses.paid': 'Pagado',
    'payment.statuses.failed': 'Fallido: la retención se rechazó al cobrarla',
    'payment.statuses.released': 'Liberado: se canceló la retención',
    'payment.statuses.refunded': 'Reembolsado',
    'payment.statuses.partiallyRefunded': 'Reembolsado en parte',
    'payment.refundedAmountDescription':
      'Lo que se ha reembolsado del pago hasta ahora, en la unidad más pequeña de la moneda.',
    'refund.heading': 'Reembolso',
    'refund.left':
      'Aún se pueden reembolsar {{amount}} de los {{total}} pagados.',
    'refund.amount': 'Importe a reembolsar',
    'refund.start': 'Reembolsar',
    'refund.confirm': 'Reembolsar {{amount}} ahora',
    'refund.working': 'Reembolsando…',
    'refund.done': '{{amount}} reembolsados.',
    'refund.failed': 'No se pudo hacer el reembolso. Inténtelo de nuevo.',
    'payment.description':
      'La retención en la tarjeta y cómo se pagó el pedido, tal como lo ve el cliente. La transacción guarda el resto. El cobro se hace cuando el pedido se marca como enviado o recogido, o mediante la tarea del sexto día.',
    'payment.methodDescription':
      'De la lista única de formas de pago de la plataforma: una tarjeta (o una billetera digital sobre ella), un débito bancario, PayPal, efectivo, un cheque, Zelle u otro. La forma de pago es el instrumento, nunca el procesador de pagos.',
    'payment.processorMethodDescription':
      'Cómo nombra Stripe el instrumento (card, link, us_bank_account, cashapp), para un pedido que cobró Stripe.',
    'payment.captureByDescription':
      'Cuándo cobra la tarea la retención si nadie lo ha hecho.',
    'payment.payAgainByDescription':
      'Tras un rechazo: el pedido caduca si no se paga antes de esa fecha.',
    'payment.entriesDescription':
      'Pagos recibidos fuera del procesador de tarjetas, para un pedido que se paga al recogerlo: una fila por pago. Cuando cubren el total, el pedido está pagado y se puede marcar como recogido.',
    'payment.reportDescription':
      'El pago que el cliente dice haber enviado por adelantado por Zelle o con cheque, mientras espera al banco. No es dinero: el pedido está pagado cuando se asigna la fila del banco o se registra el pago como recibido.',
    'pickup.label': 'Pagar al recoger',
    'pickup.description':
      'Se paga al recoger el pedido: los pagos están en el pedido.',
    'transactions.checkoutSessionID': 'ID de la sesión de Stripe Checkout',
    'carts.wholeQuantity':
      'La cantidad debe ser un número entero de al menos uno.',
    'users.cartDescription':
      'El carrito abierto de este usuario, mediante la relación `customer` propia del plugin; un carrito ya pedido no aparece. Solo lectura: los carritos se gestionan desde la tienda, nunca se editan aquí.',
    'locations.offersPickupDescription':
      'Los clientes pueden elegir recoger los pedidos de la tienda en esta sede en lugar de recibirlos por envío. La habilita como opción en el control de existencias por producto y al finalizar la compra.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
