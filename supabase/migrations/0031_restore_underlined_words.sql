-- Restores the underline formatting lost on import for the 35
-- "choose the best alternative/synonym/antonym to replace the underlined
-- word(s)" English questions (verified live — none of these 35 rows had any
-- underline markup, HTML or otherwise, so students had no way to know which
-- word the question was even asking about). The underlined span was
-- reconstructed from the correct answer option's meaning (the correct
-- choice is always a synonym/replacement for the underlined word/phrase),
-- reviewed against the actual stored text before writing this migration.
-- Rendered by MathText.tsx's new <u>...</u> handling.
update questions set question_text = replace(question_text, 'doing', '<u>doing</u>') where id = 'english_97901';
update questions set question_text = replace(question_text, 'put up with', '<u>put up with</u>') where id = 'english_97910';
update questions set question_text = replace(question_text, 'disappear', '<u>disappear</u>') where id = 'english_97912';
update questions set question_text = replace(question_text, 'let out', '<u>let out</u>') where id = 'english_97906';
update questions set question_text = replace(question_text, 'switches off', '<u>switches off</u>') where id = 'english_97919';
update questions set question_text = replace(question_text, 'produce', '<u>produce</u>') where id = 'english_97902';
update questions set question_text = replace(question_text, 'passed out', '<u>passed out</u>') where id = 'english_97907';
update questions set question_text = replace(question_text, 'fainted', '<u>fainted</u>') where id = 'english_97896';
update questions set question_text = replace(question_text, 'catch on', '<u>catch on</u>') where id = 'english_97913';
update questions set question_text = replace(question_text, 'died', '<u>died</u>') where id = 'english_97897';
update questions set question_text = replace(question_text, 'resembles', '<u>resembles</u>') where id = 'english_97900';
update questions set question_text = replace(question_text, 'tested', '<u>tested</u>') where id = 'english_97917';
update questions set question_text = replace(question_text, 'overlook', '<u>overlook</u>') where id = 'english_97914';
update questions set question_text = replace(question_text, 'cause', '<u>cause</u>') where id = 'english_97898';
update questions set question_text = replace(question_text, 'omit', '<u>omit</u>') where id = 'english_97904';
update questions set question_text = replace(question_text, 'finish', '<u>finish</u>') where id = 'english_97903';
update questions set question_text = replace(question_text, 'postponed', '<u>postponed</u>') where id = 'english_97911';
-- Also fixes a separate missing-space data bug in this one row ("talk himround" -> "talk him round").
update questions set question_text = replace(question_text, 'talk himround', '<u>talk him round</u>') where id = 'english_97918';
update questions set question_text = replace(question_text, 'pulled down', '<u>pulled down</u>') where id = 'english_97908';
update questions set question_text = replace(question_text, 'refuse', '<u>refuse</u>') where id = 'english_97916';
update questions set question_text = replace(question_text, 'wear off', '<u>wear off</u>') where id = 'english_97915';
update questions set question_text = replace(question_text, 'participate', '<u>participate</u>') where id = 'english_97899';
update questions set question_text = replace(question_text, 'proposed', '<u>proposed</u>') where id = 'english_97909';
update questions set question_text = replace(question_text, 'discuss', '<u>discuss</u>') where id = 'english_97905';
update questions set question_text = replace(question_text, 'mending', '<u>mending</u>') where id = 'english_95739';
update questions set question_text = replace(question_text, 'exciting', '<u>exciting</u>') where id = 'english_95745';
update questions set question_text = replace(question_text, 'eat', '<u>eat</u>') where id = 'english_95700';
update questions set question_text = replace(question_text, 'Exactly', '<u>Exactly</u>') where id = 'english_95736';
update questions set question_text = replace(question_text, 'comfortable', '<u>comfortable</u>') where id = 'english_95830';
update questions set question_text = replace(question_text, 'looked after', '<u>looked after</u>') where id = 'english_95984';
update questions set question_text = replace(question_text, 'old', '<u>old</u>') where id = 'english_95730';
update questions set question_text = replace(question_text, '1,5 h', '<u>1,5 h</u>') where id = 'english_70333';
update questions set question_text = replace(question_text, '$0.12', '<u>$0.12</u>') where id = 'english_70328';
update questions set question_text = replace(question_text, '2 s. 6 d.', '<u>2 s. 6 d.</u>') where id = 'english_70329';
update questions set question_text = replace(question_text, '£25', '<u>£25</u>') where id = 'english_70330';
