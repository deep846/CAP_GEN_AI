namespace store;

using { cuid } from '@sap/cds/common';

entity Items : cuid {
  sku           : String(40);
  name          : String(100);
  stock         : Integer;           // current stock on hand
  reorderPoint  : Integer;           // when stock <= this, buy
  price         : Decimal(10,2);
  lastSoldOn    : Date;
  demandScore   : Integer;           // optional: higher = sells faster
}   