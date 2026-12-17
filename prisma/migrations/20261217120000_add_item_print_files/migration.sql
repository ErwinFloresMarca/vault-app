-- Archivos de impresión (STL/3MF/…) o enlaces de origen por item, solo admin (m22)
CREATE TABLE "ItemPrintFile" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "storedName" TEXT,
    "size" INTEGER,
    "url" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemPrintFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ItemPrintFile_storedName_key" ON "ItemPrintFile"("storedName");

CREATE INDEX "ItemPrintFile_itemId_idx" ON "ItemPrintFile"("itemId");

ALTER TABLE "ItemPrintFile" ADD CONSTRAINT "ItemPrintFile_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "CollectionItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
