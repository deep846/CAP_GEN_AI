using { store as s } from '../db/schema';

service AdviceService {

  entity items as projection on s.Items;

  type AdviceRow {
    sku        : String;
    name       : String;
    neededQty  : Integer;
    urgency    : String;   // e.g. 'URGENT', 'SOON', 'NORMAL'
    reason     : String;   // short explanation
    stock      : Integer;
    reorderPoint: Integer;
    price      : Decimal(10,2);
  }

  // Ask the AI to decide what to buy urgently from current inventory snapshot.
  action adviseUrgent(limit: Integer) returns array of AdviceRow;

  // (Optional) free-form natural language question over today's inventory
  action askInventory(question: String) returns String;
}
