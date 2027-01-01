## Learning objectives

By the end of this chapter, you should be able to apply client/server and HTTP concepts and identify responsible AI-use boundaries (CLO1, CLO4). These activities are formative and do not affect grades.

> [!NOTE]
> **Independent study: 180 minutes.** Learn 35 min (read, annotate and answer the embedded prompts); Try 45 min; Quiz 15 min; Lab 70 min; Reflect 15 min.

## 1. What happens when you open a website?

### Browser, server and database

Imagine opening a campus portal to see your registered courses. Your browser is the client: it asks for a resource and displays information. The server receives the request, decides how to process it and returns a response. A backend is the application logic running on the server; a database is a separate system for storing and retrieving data. A server can respond without a database, for example when serving a static HTML file. [1]

```flow
Browser -> HTTP request -> Server -> HTTP response -> Browser
```

Figure 1. Request and response cycle. Original DSE teaching diagram, based on [1].

A real browser can request many files for one page: an HTML document, stylesheets, JavaScript and images. It may also request data later, after you click a button. This explains why a page can look correct but still fail to retrieve information.

### URLs and requests

Consider the illustrative URL `https://example.com/courses?year=2`. HTTPS specifies secure HTTP transport, example.com identifies the host, /courses identifies the path, and year=2 is a query parameter. The browser uses the URL to identify the resource, while the HTTP method describes the intended operation. [1,2]

Predict: if the host is correct but the path is wrong, which system should you investigate first? Explain why changing CSS is unlikely to fix this problem.

## 2. HTTP: requests and responses

### Read the exchange

HTTP defines rules for communicating between client and server. A GET request asks for a representation of a resource; POST asks the target resource to process the supplied content. Headers carry metadata. A response includes a status code and may include content. [2]

```http
GET /courses HTTP/1.1
Host: example.com
Accept: application/json
```

This illustrative request asks for course data. A possible response is:

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"course":"WEF201"}
```

The body is data, not necessarily the final page. The browser application can interpret it and display course information. The messages are simplified examples; a real response may contain additional headers.

### Interpret status codes

| Status | Meaning | Campus example |
| --- | --- | --- |
| 200 | OK | Course list returned |
| 401 | Authentication needed | Sign in first |
| 403 | Forbidden | Current user lacks access |
| 404 | Not found | Requested path unavailable |
| 500 | Server error | Unexpected processing failure |

A 200 response does not guarantee that your application is correct. A server could return the wrong data or JavaScript could fail to render it. Likewise a 404 does not automatically mean your internet connection is broken. These distinctions help us debug systematically. [2]

> [!TIP]
> Predict the status before running each simulated request in Try. Compare your prediction with the actual result, then explain the difference.

### Observe an actual request

On a laptop, open a non-sensitive public webpage, open browser developer tools, select Network and reload. Select the document request. Record its method, status and content type. Do not copy cookies, authorization headers or personal information. You can inspect the official illustrated guide if you are using a phone: [Chrome DevTools Network panel — guide and screenshots](https://developer.chrome.com/docs/devtools/network/overview/). [3]

Figure 2. Authentic Network panel screenshots are in the linked official Chrome for Developers guide. Open the source rather than copying the images; no third-party image is embedded.

Compare what you observe with the offline simulator. The simulator returns values from JavaScript and does not contact a server. A local file opened directly from disk is not a real HTTP server.

## 3. The three web technologies

### Structure, presentation and behavior

HTML provides semantic structure, CSS controls styles and layout, and JavaScript adds behavior. [4] For example, a study portal might have a heading, a button and a message.

```html
<h1>Study Planner</h1>
<button id="show">Show plan</button>
<p id="message">Waiting</p>
```

```css
button { background: navy; color: white; }
```

```js
document.querySelector('#show').addEventListener('click', () => {
  document.querySelector('#message').textContent = 'Review Week 1';
});
```

The HTML creates the elements; CSS changes the appearance of the button; JavaScript listens for a click and updates the paragraph. The browser represents elements in the Document Object Model (DOM). Updating the paragraph changes the visible page, not a database. You will learn more DOM programming in later weeks.

```flow
HTML structure -> CSS appearance -> JS event -> Visible update
```

Figure 3. Responsibilities in the worked example. Original DSE teaching diagram.

Before testing, predict which code you would edit to change the background, heading or click response. Try each change separately. If the button stops working, check whether the element ID matches the JavaScript selector.

## 4. Responsible development in the AI era

AI can help explain an error, suggest alternative code or propose test cases. It cannot replace your responsibility for understanding the work. Do not give an AI tool private student data, passwords, tokens, or restricted assessment material. Follow the lecturer's approved AI-use instructions.

For example, ask for a hint about why a click event fails, then inspect the selector and test the proposed correction yourself. Record what was suggested, what you changed, and what evidence confirms that it works. This is a learning activity, not permission to use AI in a restricted assessment.

> [!WARNING]
> A convincing explanation is not evidence. Run the code, test normal and error cases, and explain your decisions in your own words.

## 5. Check your understanding

Explain why a browser, server and database are different. Predict the appropriate status for an unavailable path and for an unexpected server failure. Explain how a JavaScript update differs from saving data to a database. Describe a safe way to use AI for debugging.

Continue to Try, then complete the formative Quiz and Lab. Use your final reflection to identify one mistake and one test result.

## References

1. [MDN Web Docs — How the web works](https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works). Client/server, URL and networking overview.
2. [IETF RFC 9110 (2022) — HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html). Methods, messages and status codes.
3. [Chrome for Developers — Network panel](https://developer.chrome.com/docs/devtools/network/overview/). Practical inspection and official screenshots.
4. [MDN Web Docs — The web standards model](https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/The_web_standards_model). HTML, CSS and JavaScript responsibilities.

Course alignment: approved WEF201 CourseSpec v1.0, Week 1. External references checked 1 January 2027. The examples and diagrams are original instructional material.
