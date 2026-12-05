-- AlterTable
ALTER TABLE "Projekt" ADD COLUMN     "pflichtProtokolle" "ProtokollTyp"[] DEFAULT ARRAY[]::"ProtokollTyp"[];
