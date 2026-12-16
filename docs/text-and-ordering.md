# Text, appearance, and ordering

Open **Developer Mode** from the public website or configured local preview, then sign in to the owner editor. These controls update your draft immediately. Use **Preview public view** to review the result, then **Return to editing** and **Save changes** to keep it in the shared live portfolio. Visible public and configured local views refresh within about five seconds, or when you return to their tabs.

The optional filesystem editor, started without the shared preview configuration, instead saves an independent snapshot in `src/content/portfolio.json`. Those local file changes do not update the live site.

## Edit directly on the page

Choose **Edit text on page** in the editor toolbar. Pencils appear beside visible text, including text inside cards, links, and open detail dialogs. A pencil opens a separate text panel without activating its underlying card or link. Edit the wording, hide it, or change its size, then choose **Apply to draft**. **Delete text** clears its displayed words. Use **Save changes** in Developer Mode to keep the draft.

Ordinary prose and interface wording update their original fields. Some displayed values also control behavior, such as a resource format or a project year. Editing their displayed wording creates a text override while retaining the underlying value. **Text recovery** in the full editor can restore hidden text or remove a display override. Cleared ordinary content remains editable in its original content section. **Preview public view** hides the pencils so you can inspect the public appearance.

## Edit website text

Use the content sections for profile text, work descriptions, project blocks, course details, photo captions, and other portfolio content. **Website text** contains interface copy such as section headings, navigation labels, buttons, and messages. **Find website text** filters its fields by their labels or current text; clear the search to see all fields again.

Some interface strings contain tokens such as `{name}` or `{count}`. Keep the tokens when you want the current profile name or count inserted automatically. You can replace the surrounding wording. Clearing a text field removes that displayed text; it does not delete its containing entry. Essential control names may remain available to assistive technology.

HTML text editing does not change words embedded in a PDF, photograph, diagram, or video. Edit that source file and use **Upload replacement** to replace the asset. Accessibility image descriptions, asset paths, and URLs have their own fields and do not receive visual text styling controls.

## Hide or resize individual text

The controls beneath eligible text fields apply to that field:

- **Hide text** hides its displayed text while keeping the stored value. Uncheck it to restore the text.
- **Text size** accepts **25–400%** of the field's normal size. Type a value or use the number input arrows. Valid changes update the draft; incomplete or out-of-range input returns to the last valid size when you leave the field or press Enter.
- **Reset style** restores **100%** and unhides the text. It does not replace the field's wording.

Hidden text and empty text are different editing states: hiding preserves the value for later reuse; clearing changes the value itself. Item-level **Hide from public view**, **Placeholder content**, and course-grade visibility controls govern the containing item independently.

## Large text and long values

Header text can wrap and increase the header's height. Navigation and section links account for that height. An exceptionally tall header scrolls with the page so it cannot cover the content; its opened navigation menu remains within the viewport. Work dates and locations wrap, and footer controls keep enough space to remain readable.

A long, enlarged dialog title has its own scroll area so the close/navigation controls and the main content remain available. Use Tab to focus an overflowing title, then arrow keys or Page Up/Page Down to read it. Closing a nested document returns focus to the control that opened it.

The focused layout fixture passed in **Chrome, Firefox, and WebKit** with realistic long values at **400%** sizing at **1440, 390, and 320 CSS pixels**. It covers header navigation, work metadata, footer controls, oversized project/course titles, nested documents, keyboard scrolling and focus return, desktop/mobile transitions, and hot reload. A separate before/after comparison of nine default-layout regions at 1440 and 390 pixels found no changes greater than one pixel; normal header heights remain 76 and 62 pixels respectively. These are scoped fixture results, not a guarantee for every possible content combination or a physical-device test.

## Adjust introduction icons

In **Appearance**, change **Cal and social icon scale**. The default is **1.7**, which makes the Cal, LinkedIn, and GitHub marks 70% larger than their original size. The allowed range is **0.5–3**, in steps of **0.1**. This setting changes those introduction icons, not all icons throughout the site.

## Reorder whole sections

Open **Developer Mode → Section order**. Drag the handle beside any heading to move the entire section, or use **Move up** and **Move down**. The page and its navigation use the same order. This includes Summary, Work History, University Projects, Coursework, Skills, Fun Facts, Contact, and any additional custom sections.

The default is **Coursework → Skills → Fun Facts**. Custom sections appear in the order controls automatically. Hidden custom sections keep their saved positions, and their labels indicate that they are not currently shown publicly. Changing a section's position does not change its entries, text formatting, or media.

Preview the arrangement, then choose **Save changes** to keep it. The order is also included in portable exports and is restored by import/save. **Discard changes** restores the saved arrangement.

## Reorder entries

Use the drag handle beside an entry with a mouse, pen, or touch. A line shows the proposed insertion point; release to move the entry. Press Escape while dragging to cancel. Dragging near the scroll area's edge scrolls a long list. A drag changes the draft only when you drop the entry.

For keyboard use, expand the entry and choose **Move up** or **Move down**. The moved entry keeps focus, and expanded entries remain expanded. Single-entry lists cannot be reordered until another entry exists.

Ordering works within each list: work entries, projects, semesters, courses, resources, photos, content blocks, bullets, awards, and performances. For example, dragging a course rearranges courses within its semester; it does not transfer the course to another semester. Nested lists have their own handles. Project years are still displayed newest first, with content order determining the order inside a year.

Text styles stay with entries that have stable IDs. Styles on simple bullet strings follow those strings when you move them, and later bullet styles shift correctly when an earlier bullet is removed. Keep IDs stable when editing the JSON directly.

## Save, discard, and back up

**Save changes** writes content, text styles, appearance settings, and ordering to shared live storage when using the owner editor. This is the editor opened by both Pages and the configured local preview. Only the independent filesystem mode writes repository files. Previewing or closing the editor preserves the in-memory draft but does not save it. **Discard changes**, followed by **Discard unsaved changes**, restores the latest saved content and styles.

**Export portfolio data** includes your current draft and referenced portfolio assets in a portable archive. **Import portfolio data** fills a draft; review it and save to make it permanent. Uploaded files are staged immediately, so discarding a draft does not delete them. Owner saves refresh the shared viewers automatically; filesystem saves do not deploy or change the live website. See [hosted editing and backups](hosted-editing.md).
