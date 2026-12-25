-- Contact form messages are longer than VARCHAR(191). Existing text is kept.
ALTER TABLE `notification` MODIFY `message` TEXT NOT NULL;
