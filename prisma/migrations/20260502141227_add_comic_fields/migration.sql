-- AlterTable
ALTER TABLE "script_projects" ADD COLUMN     "comicCoverPath" TEXT,
ADD COLUMN     "comicStatus" TEXT DEFAULT 'none';

-- AlterTable
ALTER TABLE "script_scenes" ADD COLUMN     "comicCaption" TEXT,
ADD COLUMN     "comicImagePath" TEXT,
ADD COLUMN     "comicImagePrompt" TEXT,
ADD COLUMN     "comicStatus" TEXT DEFAULT 'pending';
