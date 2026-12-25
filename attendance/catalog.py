"""Reference data for the fictional attendance dataset.

Every organisation, person, project and email here is invented for this portfolio
project. Daily rates and targets are realistic in size but not real figures.
"""

PROGRAMMES = [
    ("NUT", "Nutrition"),
    ("SR", "Self-Reliance"),
    ("SMEP", "SMEP Engineering"),
    ("DRR", "DRR"),
]

# Programmes where duplicates are allowed (one household, or one person, in more than one list)
DUPLICATES_ALLOWED = {"NUT"}

# org_id, name, email domain, type
ORGANISATIONS = [
    ("WFP", "World Food Programme", "wfp.example", "WFP"),
    ("CP01", "Brightwater Relief Society", "brightwater.example", "CP"),
    ("CP02", "Sundarpur Development Trust", "sundarpur.example", "CP"),
    ("CP03", "Bayshore Community Action", "bayshore.example", "CP"),
    ("CP04", "Greenleaf Livelihoods Bangladesh", "greenleaf.example", "CP"),
    ("CP05", "Mothercare Outreach Foundation", "mothercare.example", "CP"),
    ("CP06", "Hillside Resilience Network", "hillside.example", "CP"),
]

# project_id, programme, camp, title, collecting orgs, target, daily rate USD, months (2022)
PROJECTS = [
    ("PRJ-01", "SMEP", 12, "Slope Stabilization", ["CP04"], 80, 4.0, [9, 10, 11]),
    ("PRJ-02", "SMEP", 18, "Drainage Clearing", ["CP06"], 80, 4.0, [9, 10]),
    ("PRJ-03", "SMEP", 22, "Pathway Repair", ["CP04", "CP06"], 60, 4.0, [10, 11]),
    ("PRJ-04", "SR", 4, "Sanitary Napkin Production", ["CP02"], 50, 3.5, [9, 10, 11]),
    ("PRJ-05", "SR", 8, "Tailoring", ["CP02"], 50, 3.5, [9, 10]),
    ("PRJ-06", "SR", 26, "Homestead Gardening", ["CP03"], 50, 3.5, [10, 11]),
    ("PRJ-07", "NUT", 8, "Mother & Child Benefit Program", ["CP05"], 60, 3.0, [9, 10, 11]),
    ("PRJ-08", "NUT", 14, "Mother & Child Benefit Program", ["CP05", "CP01"], 60, 3.0, [9, 10, 11]),
    ("PRJ-09", "NUT", 26, "Mother & Child Benefit Program", ["CP03"], 50, 3.0, [10, 11]),
    ("PRJ-10", "DRR", 12, "Fire Safety Volunteers", ["CP01"], 30, 3.0, [9, 10, 11]),
    ("PRJ-11", "DRR", 15, "Cyclone Preparedness Volunteers", ["CP01"], 30, 3.0, [10, 11]),
    ("PRJ-12", "DRR", 26, "Early Warning Volunteers", ["CP06", "CP03"], 30, 3.0, [9, 10]),
]
RESERVE_SHARE = 0.2      # 100 needed -> 20 more on the long list
NO_SHOW_DAYS = 3         # missed working days in a row before someone else is brought in

# Camps in the schematic map: camp number -> area
AREAS = {
    "Kutupalong": list(range(1, 9)),
    "Balukhali": list(range(9, 17)),
    "Ukhia south": list(range(17, 21)),
    "Teknaf": list(range(21, 33)),
}

# Dashboard accounts (all fictional): email, name, role, scope
USERS = [
    ("admin@wfp.example", "Farhana Islam", "wfp_admin", None),
    ("nutrition@wfp.example", "Rashed Karim", "wfp_programme", "NUT"),
    ("selfreliance@wfp.example", "Nadia Rahman", "wfp_programme", "SR"),
    ("smep@wfp.example", "Arifur Rahman", "wfp_programme", "SMEP"),
    ("drr@wfp.example", "Selina Akter", "wfp_programme", "DRR"),
    ("focal@brightwater.example", "Jahid Hasan", "cp", "CP01"),
    ("focal@sundarpur.example", "Moumita Das", "cp", "CP02"),
    ("focal@bayshore.example", "Kamal Uddin", "cp", "CP03"),
    ("focal@greenleaf.example", "Sharmin Sultana", "cp", "CP04"),
    ("focal@mothercare.example", "Rokeya Begum", "cp", "CP05"),
    ("focal@hillside.example", "Abul Kalam", "cp", "CP06"),
]
# Data entry operators per organisation (they submit through the ODK-style form)
DEOS_PER_ORG = 3

MALE_NAMES = ["Mohammad", "Abdul", "Nur", "Rashid", "Jamal", "Karim", "Salim", "Hamid", "Yusuf", "Anwar",
              "Rafiq", "Ismail", "Hasan", "Kabir", "Faruk", "Shafiq", "Alam", "Habib", "Jafar", "Mizan"]
FEMALE_NAMES = ["Fatema", "Rahima", "Ayesha", "Nur Begum", "Khadija", "Hasina", "Rokeya", "Jamila", "Amina",
                "Sufia", "Monowara", "Rashida", "Shamima", "Taslima", "Hafsa", "Rabeya", "Salma", "Asma", "Momtaz", "Jannat"]
FAMILY_NAMES = ["Ullah", "Hossain", "Alam", "Begum", "Khatun", "Islam", "Ahmed", "Rahman", "Mia", "Akter"]
