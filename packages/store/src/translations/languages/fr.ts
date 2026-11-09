import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The store module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  store: {
    group: 'Ecommerce',
    'weightUnits.g': 'grammes',
    'weightUnits.oz': 'onces',
    'weight.description':
      'En {{unit}}. L’expédition est tarifée selon le poids du panier : une brochure et un ensemble de volumes ne paient pas le même prix.',
    'weight.overridesDescription':
      'En {{unit}}. Remplace le poids du produit pour cette variante ; laissez vide pour utilizer celui du produit.',
    'products.categoriesDescription':
      'La taxonomie imbriquée à laquelle appartient ce produit.',
    'products.collectionsDescription':
      'Regroupements commerciaux à plat pour les pages de présentation (p. ex. « Idées cadeaux ») — distincts des catégories imbriquées ci-dessus.',
    'products.isBundle': 'Ce produit est un lot',
    'products.isBundleDescription':
      'Activez pour composer ce produit à partir d’autres produits (p. ex. « Guides de terrain — coffret complet » à partir de ses 10 volumes, ou « Coffret du Nouvel An » à partir d’articles sans lien entre eux). Les produits qui le composent restent listés et achetables séparément ; acheter le lot ne modifie pas leur stock.',
    'products.bundleItem': 'Article du lot',
    'products.bundleItems': 'Articles du lot',
    'products.bundleItemsDescription':
      'Les produits compris dans ce lot, et la quantité de chacun.',
    'variants.detailDescription':
      'Détail facultatif propre à cette variante (p. ex. « Grand, avec boîte cadeau ») — non affiché s’il est laissé vide.',
    'images.onePrimary': 'Une seule image peut être marquée comme principale',
    'images.image': 'Image',
    'images.images': 'Images',
    'images.description':
      'Marquez au plus une image comme principale — la boutique utilize la première image si aucune n’est marquée.',
    'images.primary': 'Principale',
    'identifiers.identifier': 'Identifiant',
    'identifiers.identifiers': 'Identifiants',
    'identifiers.description':
      'Identifiants externes de cet article (ISBN, UPC, ASIN, etc.). Ajoutez-en autant que nécessaire.',
    'identifiers.labelDescription':
      'Affiché seulement quand « Type » vaut « Autre ».',
    'identifiers.types.isbn': 'ISBN',
    'identifiers.types.upc': 'UPC',
    'identifiers.types.ean': 'EAN',
    'identifiers.types.asin': 'ASIN',
    'identifiers.types.gtin': 'GTIN',
    'identifiers.types.mpn': 'MPN',
    'identifiers.types.other': 'Autre',
    'scanCode.valueDescription':
      'Ce qu’un lecteur de code-barres ou de code QR lit pour cet article — en général l’un des identifiants ci-dessus, ou un code interne. Laissez vide si cet article n’est pas destiné à être scanné.',
    'scanCode.formats.qr': 'Code QR',
    'scanCode.formats.code128': 'Code-barres (Code 128)',
    'scanCode.formats.ean13': 'Code-barres (EAN-13)',
    'scanCode.formats.upcA': 'Code-barres (UPC-A)',
    'stock.locationStock': 'Stock du lieu',
    'stock.stockByLocation': 'Stock par lieu',
    'stock.description':
      'Le stock disponible dans chaque lieu proposant le retrait. Un lieu absent de cette liste n’est pas du tout suivi ici — considérez-le comme indisponible au retrait, pas comme un stock nul.',
    'productCollections.descriptionDescription':
      'Court texte de présentation pour la page de cette collection — pas la description propre du produit.',
    'productCollections.heroImageDescription':
      'Image de bannière facultative pour la page de cette collection.',
    'coupons.codeDescription':
      'Ce que le client saisit ; les lettres sont stockées en majuscules.',
    'coupons.activeDescription':
      'Décochez pour désactiver le code sans supprimer son historique.',
    'coupons.kinds.percent': 'Pourcentage de réduction',
    'coupons.kinds.fixed': 'Montant fixe de réduction',
    'coupons.valueDescription':
      'Un pourcentage, ou un montant dans la plus petite unité de la devise.',
    'coupons.maxRedemptionsDescription':
      'Combien de commandes peuvent utilizer ce code : 1 pour une seule fois, un nombre, ou vide pour aucune limite.',
    'coupons.redemptionsDescription':
      'Compté quand une commande est confirmée.',
    'coupons.validFromDescription': 'Vide : valable immédiatement.',
    'coupons.validUntilDescription': 'Vide : n’expire jamais.',
    'coupons.customerDescription':
      'Une remise permanente pour un compte : elle s’applique d’elle-même au paiement de ce compte et ne peut être saisie par personne d’autre. Laissez vide pour un code que tout le monde peut saisir.',
    'storeSettings.tier': 'Palier de remise sur quantité',
    'storeSettings.tiers': 'Paliers de remise sur quantité',
    'storeSettings.tiersDescription':
      'Une remise sur toute la boutique selon la taille de la commande : le palier le plus élevé qu’atteint le sous-total d’un panier s’applique une fois, à toute la commande. Montants dans la plus petite unité de la devise.',
    'storeSettings.thresholdDescription':
      'Sous-total à partir duquel ce palier s’applique.',
    'storeSettings.rate': 'Tarif d’expédition',
    'storeSettings.rates': 'Tarifs d’expédition',
    'storeSettings.ratesDescription':
      'Un tarif par groupe de destinations. Un tarif qui ne nomme aucun pays couvre tout le reste. Le poids du panier choisit la tranche ; un panier plus lourd que la dernière tranche ne peut pas y être expédié.',
    'storeSettings.rateLabelDescription':
      'Affiché au client comme ligne d’expédition, p. ex. « Envoi standard ».',
    'storeSettings.countriesDescription':
      'Les pays que couvre ce tarif. Laissez vide pour le tarif qui couvre tous les autres pays.',
    'storeSettings.freeAboveDescription':
      'Expédition gratuite quand le sous-total après remise atteint ce montant. Laissez vide pour ne pas offrir l’expédition.',
    'storeSettings.band': 'Tranche de poids',
    'storeSettings.bands': 'Tranches de poids',
    'storeSettings.bandsDescription':
      'Chaque tranche est un poids maximal en {{unit}} et un montant forfaitaire.',
    'storeSettings.bandUpToDescription': 'Jusqu’à ce nombre de {{unit}}.',
    'storeSettings.taxRate': 'Taux de taxe',
    'storeSettings.taxRates': 'Taux de taxe',
    'storeSettings.taxRatesDescription':
      'Un taux selon la destination de la commande : le pays et la région du lieu de retrait, ou ceux de l’adresse de livraison. Les destinations sans correspondance sont taxées à 0 %.',
    'storeSettings.regionDescription':
      'Un État ou une province, quand le pays en a besoin ; laissez vide pour tout le pays.',
    'fulfillment.methods.ship': 'Expédier à une adresse',
    'fulfillment.methods.pickup': 'Retirer sur place',
    'fulfillment.methodDescription':
      'Comment cette commande parvient au client, choisi au paiement : expédiée à l’adresse de la commande, ou retirée dans un lieu.',
    'fulfillment.pickupLocationDescription':
      'Où le client retirera cette commande. Seuls les lieux où `offersPickup` est activé peuvent être choisis.',
    'fulfillment.contactPhoneDescription':
      'Comment joindre le client au sujet de cette commande. Obligatoire pour une expédition ; facultatif pour un retrait.',
    'fulfillment.groupDescription':
      'Renseigné par le personnel quand la commande est remise ou postée. La marquer comme expédiée envoie un e-mail au client.',
    'fulfillment.statuses.pending': 'En attente',
    'fulfillment.statuses.shipped': 'Expédiée',
    'fulfillment.statuses.collected': 'Retirée',
    'fulfillment.trackingReferenceDescription':
      'La référence du transporteur, s’il y en a une ; elle figure dans l’e-mail.',
    'fulfillment.statusAtDescription':
      'Apposé quand le statut quitte « En attente ».',
    'orders.customerEmailDescription':
      'L’adresse où part le courrier de la commande, sauf si elle est liée à un compte, dont l’adresse est alors utilizée.',
    'orders.customerNameDescription':
      'Le nom de l’acheteur, tel que le courrier de la commande le salue.',
    'orders.deviceTimezoneDescription':
      'Le fuseau horaire du navigateur depuis lequel la commande a été passée, sur lequel se lisent les heures de son courrier quand le compte de l’acheteur n’en indique aucun.',
    'orders.preferredLocaleDescription':
      'La langue dans laquelle la commande a été passée, celle de son courrier quand le compte de l’acheteur n’en indique aucune.',
    'orders.shippingAddress': 'Adresse de livraison',
    'lines.description':
      'Ce qui a été facturé, ligne par ligne, au prix fixé à la confirmation.',
    'lines.couponDescription':
      'Le code promo utilizé par une ligne de code promo.',
    'lines.taxRateDescription': 'Pourcentage.',
    'lines.weightDescription': '{{unit}}, à l’expédition.',
    'payment.statuses.due': 'À régler — à payer au retrait',
    'payment.statuses.authorized': 'Autorisé — bloqué, pas encore débité',
    'payment.statuses.paid': 'Payé',
    'payment.statuses.failed': 'Échoué — l’autorisation a été refusée au débit',
    'payment.statuses.released': 'Libéré — l’autorisation a été annulée',
    'payment.statuses.refunded': 'Remboursé',
    'payment.description':
      'L’autorisation sur la carte et la façon dont la commande a été payée, telles que le client les voit. La transaction contient le reste. Le débit a lieu quand la commande est marquée expédiée ou retirée, ou par la tâche du sixième jour.',
    'payment.methodDescription':
      'Tiré de la liste unique des moyens de paiement de la plateforme : une carte (ou un portefeuille adossé à une carte), un prélèvement bancaire, PayPal, des espèces, un chèque, Zelle, ou autre. Le moyen est l’instrument, jamais le prestataire de paiement.',
    'payment.processorMethodDescription':
      'Le nom que Stripe donne à l’instrument (card, link, us_bank_account, cashapp), pour une commande encaissée par Stripe.',
    'payment.captureByDescription':
      'Quand la tâche débite l’autorisation si personne ne l’a fait.',
    'payment.payAgainByDescription':
      'Après un refus : la commande expire si elle n’est pas payée d’ici là.',
    'payment.entriesDescription':
      'Les paiements reçus hors du prestataire de paiement par carte, pour une commande payée au retrait : une ligne par paiement. Dès qu’ils couvrent le total, la commande est payée et peut être marquée retirée.',
    'payment.reportDescription':
      'Le paiement que le client dit avoir envoyé à l’avance par Zelle ou par chèque, en attendant la banque. Ce n’est pas de l’argent : la commande est payée dès que la ligne bancaire est affectée ou que le paiement est enregistré comme reçu.',
    'pickup.label': 'Payer au retrait',
    'pickup.description':
      'Payée au retrait : les paiements figurent sur la commande.',
    'users.cartDescription':
      'Le ou les paniers e-commerce de cet utilizateur, via la relation `customer` propre au plugin. En lecture seule — les paniers se gèrent depuis la boutique, jamais ici.',
    'locations.offersPickupDescription':
      'Les clients peuvent choisir de retirer leurs commandes de la boutique dans ce lieu au lieu de se les faire expédier. Le rend disponible dans le suivi du stock par produit et au paiement.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
